import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Columns2, LayoutGrid, LineChart } from 'lucide-react';
import type {
  MarketIndex,
  MarketStatus,
  OrderSide,
  StockQuote,
  TradingPsychology,
} from './types/market';
import {
  buildClientFallbackIndices,
  buildClientFallbackStocks,
  DEFAULT_SECTOR_GROUPS,
  getLocalMarketStatus,
} from './data/fallbackStocks';
import { marketDataService } from './services/marketDataService';
import { useTradingStore } from './store/useTradingStore';
import { HeaderTicker } from './components/HeaderTicker';
import { PriceBoard } from './components/PriceBoard';
import { TechnicalChart } from './components/TechnicalChart';
import { OrderPanel } from './components/OrderPanel';
import { EmotionModal, type OrderDraft } from './components/EmotionModal';
import { PortfolioTabs } from './components/PortfolioTabs';
import { AnalyticsModal } from './components/AnalyticsModal';
import { AccountModal } from './components/AccountModal';
import { ToastContainer } from './components/ToastContainer';

type WorkspaceLayout = 'ALL' | 'BOARD' | 'CHART';

export default function App() {
  // Real-time Market State
  const [stocks, setStocks] = useState<Record<string, StockQuote>>(() => buildClientFallbackStocks());
  const [indices, setIndices] = useState<Record<string, MarketIndex>>(() => buildClientFallbackIndices());
  const [groups, setGroups] = useState<Record<string, string[]>>(DEFAULT_SECTOR_GROUPS);
  const [marketStatus, setMarketStatus] = useState<MarketStatus>(() => getLocalMarketStatus());
  const [wsConnected, setWsConnected] = useState(false);
  const [dataSource, setDataSource] = useState('CONNECTING');
  const [simulationMode, setSimulationMode] = useState(false);

  // UI Selection & Modal State
  const [selectedSymbol, setSelectedSymbol] = useState<string>('VCB');
  const [layout, setLayout] = useState<WorkspaceLayout>('ALL');
  const [pendingDraft, setPendingDraft] = useState<OrderDraft | null>(null);
  const [showAnalytics, setShowAnalytics] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  const triggerSeqRef = useRef(0);
  const [externalPriceTrigger, setExternalPriceTrigger] = useState<{
    symbol: string;
    price: number;
    side?: OrderSide;
    seq: number;
  } | null>(null);

  // Connect Market Data WebSocket Service
  useEffect(() => {
    const unsubPacket = marketDataService.onPacket((packet) => {
      setMarketStatus(packet.marketStatus);
      setIndices(packet.indices);
      setDataSource(packet.source);
      if (packet.groups) setGroups(packet.groups);

      if (packet.stocks && packet.stocks.length > 0) {
        setStocks((prev) => {
          const next = { ...prev };
          for (const s of packet.stocks) {
            next[s.symbol] = s;
          }
          return next;
        });
      }
    });

    const unsubConn = marketDataService.onConnectionChange((connected, src) => {
      setWsConnected(connected);
      setDataSource(src);
    });

    marketDataService.connect();

    // Local 1-second Vietnam clock tick
    const clock = window.setInterval(() => {
      setMarketStatus(getLocalMarketStatus());
    }, 1000);

    return () => {
      unsubPacket();
      unsubConn();
      window.clearInterval(clock);
      marketDataService.disconnect();
    };
  }, []);

  // Trading Engine & Paper Account Store
  const {
    account,
    valuation,
    toasts,
    dismissToast,
    placeOrder,
    cancelOrder,
    modifyOrder,
    setupInitialCapital,
    depositVirtualCash,
    updateSettings,
    resetAccount,
    advanceVirtualTradingDay,
    importAccountData,
  } = useTradingStore(stocks, indices, marketStatus, simulationMode);

  // Subscribe to any held symbols automatically so NAV is always real-time
  const holdingSymbols = useMemo(
    () =>
      Object.values(account.holdings)
        .filter((h) => h.lots.reduce((s, l) => s + l.qty, 0) > 0)
        .map((h) => h.symbol),
    [account.holdings]
  );

  useEffect(() => {
    if (holdingSymbols.length > 0) {
      marketDataService.subscribeSymbols(holdingSymbols);
    }
  }, [holdingSymbols]);

  const handleToggleSimulation = useCallback(() => {
    setSimulationMode((prev) => {
      const next = !prev;
      marketDataService.setSimulationMode(next);
      return next;
    });
  }, []);

  const handleSelectSymbol = useCallback((symbol: string) => {
    const upper = symbol.toUpperCase();
    setSelectedSymbol(upper);
    marketDataService.subscribeSymbols([upper]);
  }, []);

  const handleClickPrice = useCallback(
    (symbol: string, priceVnd: number, suggestedSide?: OrderSide) => {
      const upper = symbol.toUpperCase();
      setSelectedSymbol(upper);
      marketDataService.subscribeSymbols([upper]);
      triggerSeqRef.current += 1;
      setExternalPriceTrigger({
        symbol: upper,
        price: priceVnd,
        side: suggestedSide,
        seq: triggerSeqRef.current,
      });
    },
    []
  );

  const handleConfirmOrderWithPsychology = useCallback(
    (psychology: TradingPsychology) => {
      if (!pendingDraft) return;
      placeOrder({
        symbol: pendingDraft.symbol,
        side: pendingDraft.side,
        type: pendingDraft.type,
        price: pendingDraft.price,
        qty: pendingDraft.qty,
        psychology,
      });
      setPendingDraft(null);
    },
    [pendingDraft, placeOrder]
  );

  const selectedQuote = stocks[selectedSymbol];
  const pendingOrders = useMemo(
    () => account.orders.filter((o) => o.status === 'PENDING'),
    [account.orders]
  );

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0b0e14] text-slate-200 overflow-hidden">
      {/* 1. Top Header Ticker (Indices + Status + Live NAV/P&L) */}
      <HeaderTicker
        indices={indices}
        marketStatus={marketStatus}
        wsConnected={wsConnected}
        dataSource={dataSource}
        simulationMode={simulationMode}
        onToggleSimulation={handleToggleSimulation}
        valuation={valuation}
        tPlusEnabled={account.settings.tPlusEnabled}
        onOpenAnalytics={() => setShowAnalytics(true)}
        onOpenSettings={() => setShowSettings(true)}
      />

      {/* Sub-bar: Workspace Layout Switcher & Quick Market Hint */}
      <div className="flex items-center justify-between px-3 py-1 bg-[#0e131d] border-b border-[#1d2638] text-[11px] shrink-0">
        <div className="flex items-center gap-1.5">
          <span className="text-slate-500 mr-1 hidden sm:inline">Bố cục:</span>
          <button
            onClick={() => setLayout('ALL')}
            className={`px-2 py-0.5 rounded flex items-center gap-1 transition-colors ${
              layout === 'ALL'
                ? 'bg-emerald-500/20 text-emerald-300 font-semibold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <LayoutGrid className="w-3 h-3" />
            <span>Toàn diện</span>
          </button>
          <button
            onClick={() => setLayout('BOARD')}
            className={`px-2 py-0.5 rounded flex items-center gap-1 transition-colors ${
              layout === 'BOARD'
                ? 'bg-emerald-500/20 text-emerald-300 font-semibold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Columns2 className="w-3 h-3" />
            <span>Bảng giá rộng</span>
          </button>
          <button
            onClick={() => setLayout('CHART')}
            className={`px-2 py-0.5 rounded flex items-center gap-1 transition-colors ${
              layout === 'CHART'
                ? 'bg-emerald-500/20 text-emerald-300 font-semibold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <LineChart className="w-3 h-3" />
            <span>Biểu đồ PTKT</span>
          </button>
        </div>

        <div className="flex items-center gap-3 text-[10px] text-slate-400">
          <span className="hidden md:inline">
            Màu HOSE:{' '}
            <b className="text-[#d946ef]">Trần (+7%)</b> •{' '}
            <b className="text-[#22c55e]">Tăng</b> •{' '}
            <b className="text-[#facc15]">TC</b> •{' '}
            <b className="text-[#ef4444]">Giảm</b> •{' '}
            <b className="text-[#06b6d4]">Sàn (-7%)</b>
          </span>
          {!marketStatus.isTradingHours && !simulationMode && (
            <button
              onClick={handleToggleSimulation}
              className="text-fuchsia-300 hover:text-fuchsia-200 underline font-medium"
            >
              Ngoài giờ GD — Bấm bật Mô phỏng để luyện tập ngay!
            </button>
          )}
        </div>
      </div>

      {/* Main High-Density Workspace */}
      <main className="flex-1 min-h-0 flex gap-1.5 p-1.5 overflow-hidden">
        {/* Left & Center Workspace (Price Board + Chart + Bottom Portfolio) */}
        <div className="flex-1 min-w-0 flex flex-col gap-1.5 overflow-hidden">
          {/* Upper Area: Price Board &/or Chart */}
          <div className="flex-[1.55] min-h-0 flex gap-1.5 overflow-hidden">
            {layout === 'ALL' && (
              <>
                <div className="flex-[1.35] min-w-0 h-full overflow-hidden">
                  <PriceBoard
                    stocks={stocks}
                    groups={groups}
                    selectedSymbol={selectedSymbol}
                    holdingSymbols={holdingSymbols}
                    onSelectSymbol={handleSelectSymbol}
                    onClickPrice={handleClickPrice}
                    onAddWatchSymbol={(sym) => marketDataService.subscribeSymbols([sym])}
                  />
                </div>
                <div className="flex-1 min-w-[340px] h-full overflow-hidden hidden xl:block">
                  <TechnicalChart symbol={selectedSymbol} quote={selectedQuote} />
                </div>
              </>
            )}

            {layout === 'BOARD' && (
              <div className="flex-1 min-w-0 h-full overflow-hidden">
                <PriceBoard
                  stocks={stocks}
                  groups={groups}
                  selectedSymbol={selectedSymbol}
                  holdingSymbols={holdingSymbols}
                  onSelectSymbol={handleSelectSymbol}
                  onClickPrice={handleClickPrice}
                  onAddWatchSymbol={(sym) => marketDataService.subscribeSymbols([sym])}
                />
              </div>
            )}

            {layout === 'CHART' && (
              <div className="flex-1 min-w-0 h-full overflow-hidden">
                <TechnicalChart symbol={selectedSymbol} quote={selectedQuote} />
              </div>
            )}
          </div>

          {/* Lower Area: Portfolio, Intraday Order Book, & Psychology Journal */}
          <div className="flex-1 min-h-[190px] max-h-[38%] overflow-hidden">
            <PortfolioTabs
              account={account}
              stocks={stocks}
              valuation={valuation}
              onSelectSymbol={handleSelectSymbol}
              onQuickSell={handleClickPrice}
              onCancelOrder={cancelOrder}
              onModifyOrder={modifyOrder}
              onAdvanceDay={advanceVirtualTradingDay}
            />
          </div>
        </div>

        {/* Right Docked Order Panel (SSI iBoard Pro style) */}
        <div className="w-[295px] xl:w-[315px] shrink-0 h-full overflow-hidden">
          <OrderPanel
            selectedSymbol={selectedSymbol}
            quote={selectedQuote}
            stocks={stocks}
            availableCash={account.cash}
            holding={account.holdings[selectedSymbol]}
            pendingOrders={pendingOrders}
            virtualDayOffset={account.virtualDayOffset}
            settings={account.settings}
            externalPriceTrigger={externalPriceTrigger}
            onSelectSymbol={handleSelectSymbol}
            onRequestConfirmOrder={(draft) => setPendingDraft(draft)}
          />
        </div>
      </main>

      {/* Pre-Trade Confirmation & Psychology Tagging Modal */}
      {pendingDraft && (
        <EmotionModal
          draft={pendingDraft}
          onCancel={() => setPendingDraft(null)}
          onConfirm={handleConfirmOrderWithPsychology}
        />
      )}

      {/* Performance & Psychology Analytics Modal */}
      {showAnalytics && (
        <AnalyticsModal
          account={account}
          valuation={valuation}
          currentVnIndex={indices.VNINDEX?.value || account.initialVnIndex || 1278.45}
          onClose={() => setShowAnalytics(false)}
        />
      )}

      {/* Onboarding (First Visit) or Account Settings Modal */}
      {(!account.settings.hasCompletedOnboarding || showSettings) && (
        <AccountModal
          account={account}
          isOnboarding={!account.settings.hasCompletedOnboarding}
          onClose={() => setShowSettings(false)}
          onSetupInitial={setupInitialCapital}
          onDeposit={depositVirtualCash}
          onUpdateSettings={updateSettings}
          onReset={resetAccount}
          onImportData={importAccountData}
        />
      )}

      {/* Toast Notifications */}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
