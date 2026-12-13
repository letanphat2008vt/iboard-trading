import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Minus, Plus, ShieldCheck } from 'lucide-react';
import type {
  AccountSettings,
  Holding,
  Order,
  OrderSide,
  OrderType,
  StockQuote,
} from '../types/market';
import {
  formatPriceBoard,
  formatVnd,
  getPriceColorClass,
  getTickSize,
  stepHosePrice,
  validateHoseLot,
  validateHoseOrderPrice,
} from '../utils/hose';
import { computeHoldingBreakdown } from '../store/useTradingStore';

interface OrderPanelProps {
  selectedSymbol: string;
  quote?: StockQuote;
  stocks: Record<string, StockQuote>;
  availableCash: number;
  holding?: Holding;
  pendingOrders: Order[];
  virtualDayOffset: number;
  settings: AccountSettings;
  externalPriceTrigger?: { symbol: string; price: number; side?: OrderSide; seq: number } | null;
  onSelectSymbol: (symbol: string) => void;
  onRequestConfirmOrder: (draft: {
    symbol: string;
    side: OrderSide;
    type: OrderType;
    price: number;
    qty: number;
    estimatedValue: number;
    estimatedFee: number;
    estimatedTax: number;
  }) => void;
}

const ORDER_TYPES: { id: OrderType; desc: string }[] = [
  { id: 'LO', desc: 'Lệnh giới hạn (nhập giá cụ thể)' },
  { id: 'MP', desc: 'Lệnh thị trường (khớp ngay giá tốt nhất)' },
  { id: 'ATO', desc: 'Khớp lệnh định kỳ mở cửa (9:00-9:15)' },
  { id: 'ATC', desc: 'Khớp lệnh định kỳ đóng cửa (14:30-14:45)' },
];

export const OrderPanel: React.FC<OrderPanelProps> = ({
  selectedSymbol,
  quote,
  stocks,
  availableCash,
  holding,
  pendingOrders,
  virtualDayOffset,
  settings,
  externalPriceTrigger,
  onSelectSymbol,
  onRequestConfirmOrder,
}) => {
  const [side, setSide] = useState<OrderSide>('BUY');
  const [orderType, setOrderType] = useState<OrderType>('LO');
  const [priceVnd, setPriceVnd] = useState<number>(quote?.matchPrice || quote?.refPrice || 0);
  const [qty, setQty] = useState<number>(100);
  const [symbolInput, setSymbolInput] = useState<string>(selectedSymbol);

  // Sync symbol changes from Price Board
  useEffect(() => {
    setSymbolInput(selectedSymbol);
    const q = stocks[selectedSymbol];
    if (q) {
      const defaultP =
        side === 'BUY'
          ? q.asks[0]?.price || q.matchPrice || q.refPrice
          : q.bids[0]?.price || q.matchPrice || q.refPrice;
      setPriceVnd(defaultP);
    }
  }, [selectedSymbol]);

  // Handle direct click on Price Board cell
  useEffect(() => {
    if (!externalPriceTrigger) return;
    if (externalPriceTrigger.side) {
      setSide(externalPriceTrigger.side);
    }
    setOrderType('LO');
    setPriceVnd(externalPriceTrigger.price);
  }, [externalPriceTrigger]);

  const breakdown = useMemo(
    () =>
      computeHoldingBreakdown(
        holding,
        settings.tPlusEnabled,
        virtualDayOffset,
        pendingOrders,
        selectedSymbol
      ),
    [holding, settings.tPlusEnabled, virtualDayOffset, pendingOrders, selectedSymbol]
  );

  // Effective price for calculating buying power / order value
  const calcPrice = useMemo(() => {
    if (!quote) return 0;
    if (orderType === 'LO') return priceVnd;
    if (orderType === 'MP') {
      return side === 'BUY'
        ? quote.asks[0]?.price || quote.matchPrice || quote.ceiling
        : quote.bids[0]?.price || quote.matchPrice || quote.floor;
    }
    return side === 'BUY' ? quote.ceiling : quote.matchPrice || quote.refPrice;
  }, [quote, orderType, priceVnd, side]);

  // Max buyable shares (floored to HOSE 100-share lot)
  const maxBuyQty = useMemo(() => {
    if (!quote) return 0;
    const reserveUnit = orderType === 'LO' ? priceVnd : quote.ceiling;
    if (reserveUnit <= 0) return 0;
    const rawShares = Math.floor(availableCash / (reserveUnit * (1 + settings.feeRate)));
    return Math.floor(rawShares / 100) * 100;
  }, [quote, orderType, priceVnd, availableCash, settings.feeRate]);

  const maxQtyForSide = side === 'BUY' ? maxBuyQty : breakdown.available;

  const estimatedValue = Math.max(0, calcPrice * qty);
  const estimatedFee = Math.round(estimatedValue * settings.feeRate);
  const estimatedTax = side === 'SELL' ? Math.round(estimatedValue * settings.sellTaxRate) : 0;
  const totalNet = side === 'BUY' ? estimatedValue + estimatedFee : Math.max(0, estimatedValue - estimatedFee - estimatedTax);

  const validationError = useMemo(() => {
    if (!quote) return 'Chọn mã cổ phiếu hợp lệ trên sàn HOSE.';
    const lotCheck = validateHoseLot(qty);
    if (!lotCheck.valid) return lotCheck.message;
    if (orderType === 'LO') {
      const pCheck = validateHoseOrderPrice(priceVnd, quote.ceiling, quote.floor);
      if (!pCheck.valid) return pCheck.message;
    }
    if (side === 'BUY') {
      const reserveUnit = orderType === 'LO' ? priceVnd : quote.ceiling;
      const needed = Math.round(reserveUnit * qty * (1 + settings.feeRate));
      if (needed > availableCash) return 'Không đủ sức mua cho khối lượng này.';
    } else if (qty > breakdown.available) {
      return `Vượt quá KL khả dụng (${breakdown.available.toLocaleString('en-US')} CP).`;
    }
    return null;
  }, [quote, qty, orderType, priceVnd, side, settings.feeRate, availableCash, breakdown.available]);

  const applyPercentQty = (pct: number) => {
    const raw = Math.floor((maxQtyForSide * pct) / 100) * 100;
    setQty(Math.max(100, raw));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (validationError || !quote) return;
    onRequestConfirmOrder({
      symbol: selectedSymbol,
      side,
      type: orderType,
      price: orderType === 'LO' ? priceVnd : calcPrice,
      qty,
      estimatedValue,
      estimatedFee,
      estimatedTax,
    });
  };

  const handleSymbolBlurOrEnter = () => {
    const upper = symbolInput.trim().toUpperCase();
    if (upper && stocks[upper]) {
      onSelectSymbol(upper);
    } else {
      setSymbolInput(selectedSymbol);
    }
  };

  const tickSize = getTickSize(priceVnd || quote?.refPrice || 10000);
  const priceToneClass = quote
    ? getPriceColorClass(priceVnd, quote.refPrice, quote.ceiling, quote.floor)
    : 'text-white';

  return (
    <aside className="flex flex-col bg-[#111622] border border-[#232e42] rounded-md overflow-hidden h-full">
      {/* Header */}
      <div className="px-3 py-2 bg-[#151b28] border-b border-[#232e42] flex items-center justify-between shrink-0">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-200">Đặt lệnh nhanh HOSE</span>
        <span className="text-[10px] text-slate-400 font-mono">
          Bước giá: <b className="text-slate-200">{tickSize}đ</b> • Lô: <b className="text-slate-200">100</b>
        </span>
      </div>

      {/* Buy / Sell Segmented Tabs */}
      <div className="grid grid-cols-2 p-2 gap-1.5 bg-[#0f141f] shrink-0">
        <button
          type="button"
          onClick={() => {
            setSide('BUY');
            if (quote?.asks[0]?.price) setPriceVnd(quote.asks[0].price);
          }}
          className={`py-2 rounded font-bold text-xs tracking-wide transition-all ${
            side === 'BUY'
              ? 'bg-[#16a34a] text-white shadow-md shadow-emerald-950/60'
              : 'bg-[#1a2233] text-slate-400 hover:text-slate-200'
          }`}
        >
          MUA
        </button>
        <button
          type="button"
          onClick={() => {
            setSide('SELL');
            if (quote?.bids[0]?.price) setPriceVnd(quote.bids[0].price);
          }}
          className={`py-2 rounded font-bold text-xs tracking-wide transition-all ${
            side === 'SELL'
              ? 'bg-[#dc2626] text-white shadow-md shadow-rose-950/60'
              : 'bg-[#1a2233] text-slate-400 hover:text-slate-200'
          }`}
        >
          BÁN
        </button>
      </div>

      {/* Order Form */}
      <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-3 py-2 space-y-3 text-xs">
        {/* Stock Symbol & Quick Ceil/Ref/Floor */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-[11px] text-slate-400">Mã chứng khoán</label>
            {quote && (
              <span className="text-[10px] text-slate-400 truncate max-w-[155px]" title={quote.companyName}>
                {quote.companyName}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={symbolInput}
              onChange={(e) => setSymbolInput(e.target.value.toUpperCase())}
              onBlur={handleSymbolBlurOrEnter}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleSymbolBlurOrEnter();
                }
              }}
              className="w-24 bg-[#0b0e14] border border-[#2a364d] focus:border-emerald-500 rounded px-2.5 py-1.5 font-mono font-bold text-sm text-white uppercase focus:outline-none"
            />
            {quote && (
              <div className="flex-1 grid grid-cols-3 gap-1 font-mono text-[10px]">
                <button
                  type="button"
                  onClick={() => {
                    setOrderType('LO');
                    setPriceVnd(quote.floor);
                  }}
                  className="bg-[#0b0e14] hover:bg-[#1a2233] border border-[#232e42] rounded py-1 text-center"
                >
                  <div className="text-[9px] text-slate-500">Sàn</div>
                  <div className="text-[#06b6d4] font-bold">{formatPriceBoard(quote.floor)}</div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOrderType('LO');
                    setPriceVnd(quote.refPrice);
                  }}
                  className="bg-[#0b0e14] hover:bg-[#1a2233] border border-[#232e42] rounded py-1 text-center"
                >
                  <div className="text-[9px] text-slate-500">TC</div>
                  <div className="text-[#facc15] font-bold">{formatPriceBoard(quote.refPrice)}</div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOrderType('LO');
                    setPriceVnd(quote.ceiling);
                  }}
                  className="bg-[#0b0e14] hover:bg-[#1a2233] border border-[#232e42] rounded py-1 text-center"
                >
                  <div className="text-[9px] text-slate-500">Trần</div>
                  <div className="text-[#d946ef] font-bold">{formatPriceBoard(quote.ceiling)}</div>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Order Type Selector */}
        <div>
          <label className="text-[11px] text-slate-400 block mb-1">Loại lệnh</label>
          <div className="grid grid-cols-4 gap-1">
            {ORDER_TYPES.map((t) => (
              <button
                key={t.id}
                type="button"
                title={t.desc}
                onClick={() => setOrderType(t.id)}
                className={`py-1.5 rounded font-mono font-bold text-[11px] border transition-colors ${
                  orderType === t.id
                    ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                    : 'bg-[#0b0e14] border-[#232e42] text-slate-400 hover:text-slate-200'
                }`}
              >
                {t.id}
              </button>
            ))}
          </div>
        </div>

        {/* Price Input with HOSE Tick Stepper */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-[11px] text-slate-400">
              Giá đặt (VND) {orderType === 'LO' && <span className="text-slate-500">• Bảng: {formatPriceBoard(priceVnd)}</span>}
            </label>
            {quote && orderType === 'LO' && (
              <div className="flex items-center gap-1.5 text-[10px] font-mono">
                {quote.bids[0]?.price > 0 && (
                  <button
                    type="button"
                    onClick={() => setPriceVnd(quote.bids[0].price)}
                    className="text-emerald-400 hover:underline"
                  >
                    Mua1: {formatPriceBoard(quote.bids[0].price)}
                  </button>
                )}
                {quote.asks[0]?.price > 0 && (
                  <button
                    type="button"
                    onClick={() => setPriceVnd(quote.asks[0].price)}
                    className="text-rose-400 hover:underline"
                  >
                    Bán1: {formatPriceBoard(quote.asks[0].price)}
                  </button>
                )}
              </div>
            )}
          </div>

          {orderType === 'LO' ? (
            <div className="flex items-center bg-[#0b0e14] border border-[#2a364d] focus-within:border-emerald-500 rounded overflow-hidden">
              <button
                type="button"
                onClick={() => {
                  const next = stepHosePrice(priceVnd, -1);
                  if (!quote || next >= quote.floor) setPriceVnd(next);
                }}
                className="px-2.5 py-2 bg-[#161e2e] hover:bg-[#1f2a40] text-slate-300 border-r border-[#232e42]"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <input
                type="number"
                step={tickSize}
                value={priceVnd || ''}
                onChange={(e) => setPriceVnd(Number(e.target.value))}
                className={`flex-1 bg-transparent text-center font-mono font-bold text-sm focus:outline-none tabular-nums ${priceToneClass}`}
              />
              <button
                type="button"
                onClick={() => {
                  const next = stepHosePrice(priceVnd, 1);
                  if (!quote || next <= quote.ceiling) setPriceVnd(next);
                }}
                className="px-2.5 py-2 bg-[#161e2e] hover:bg-[#1f2a40] text-slate-300 border-l border-[#232e42]"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="bg-[#0b0e14] border border-[#232e42] rounded px-3 py-2 font-mono text-center font-bold text-sky-300">
              {orderType} — Khớp theo thị trường (~{formatPriceBoard(calcPrice)})
            </div>
          )}
        </div>

        {/* Quantity Input + 25/50/75/100% Quick Select */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-[11px] text-slate-400">Khối lượng (CP)</label>
            <span className="text-[10px] font-mono text-slate-400">
              Tối đa:{' '}
              <button
                type="button"
                onClick={() => maxQtyForSide >= 100 && setQty(maxQtyForSide)}
                className="text-sky-300 hover:underline font-bold"
              >
                {maxQtyForSide.toLocaleString('en-US')}
              </button>
            </span>
          </div>

          <div className="flex items-center bg-[#0b0e14] border border-[#2a364d] focus-within:border-emerald-500 rounded overflow-hidden">
            <button
              type="button"
              onClick={() => setQty((q) => Math.max(100, q - 100))}
              className="px-2.5 py-2 bg-[#161e2e] hover:bg-[#1f2a40] text-slate-300 border-r border-[#232e42]"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <input
              type="number"
              step={100}
              min={100}
              value={qty || ''}
              onChange={(e) => setQty(Math.max(0, Number(e.target.value)))}
              className="flex-1 bg-transparent text-center font-mono font-bold text-sm text-white focus:outline-none tabular-nums"
            />
            <button
              type="button"
              onClick={() => setQty((q) => q + 100)}
              className="px-2.5 py-2 bg-[#161e2e] hover:bg-[#1f2a40] text-slate-300 border-l border-[#232e42]"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-4 gap-1 mt-1.5">
            {[0.25, 0.5, 0.75, 1].map((pct) => (
              <button
                key={pct}
                type="button"
                onClick={() => applyPercentQty(pct)}
                disabled={maxQtyForSide < 100}
                className="py-1 rounded text-[11px] font-mono bg-[#161e2e] hover:bg-[#212d45] disabled:opacity-40 text-slate-300 border border-[#232e42] transition-colors"
              >
                {pct * 100}%
              </button>
            ))}
          </div>
        </div>

        {/* Buying Power & Fee Breakdown */}
        <div className="bg-[#0b0e14] border border-[#1f293c] rounded p-2.5 space-y-1.5 text-[11px]">
          <div className="flex justify-between">
            <span className="text-slate-400">
              {side === 'BUY' ? 'Sức mua tối đa' : `KL ${selectedSymbol} khả dụng`}
            </span>
            <span className="font-mono font-semibold text-slate-100 tabular-nums">
              {side === 'BUY'
                ? formatVnd(availableCash)
                : `${breakdown.available.toLocaleString('en-US')} CP`}
            </span>
          </div>

          {side === 'SELL' && breakdown.t0 + breakdown.t1 + breakdown.t2 > 0 && (
            <div className="flex justify-between text-[10px] text-amber-300/90">
              <span>Đang chờ về (T+2.5)</span>
              <span className="font-mono">
                T0: {breakdown.t0} | T1: {breakdown.t1} | T2: {breakdown.t2}
              </span>
            </div>
          )}

          <div className="flex justify-between">
            <span className="text-slate-400">Giá trị lệnh</span>
            <span className="font-mono text-slate-200 tabular-nums">{formatVnd(estimatedValue)}</span>
          </div>

          <div className="flex justify-between">
            <span className="text-slate-400">Phí GD ({(settings.feeRate * 100).toFixed(2)}%)</span>
            <span className="font-mono text-slate-300 tabular-nums">{formatVnd(estimatedFee)}</span>
          </div>

          {side === 'SELL' && (
            <div className="flex justify-between">
              <span className="text-slate-400">Thuế TNCN ({(settings.sellTaxRate * 100).toFixed(2)}%)</span>
              <span className="font-mono text-slate-300 tabular-nums">{formatVnd(estimatedTax)}</span>
            </div>
          )}

          <div className="pt-1.5 border-t border-[#1f293c] flex justify-between font-bold">
            <span className="text-slate-200">{side === 'BUY' ? 'Tổng thanh toán' : 'Tiền thực nhận'}</span>
            <span className={`font-mono tabular-nums ${side === 'BUY' ? 'text-emerald-400' : 'text-rose-400'}`}>
              {formatVnd(totalNet)}
            </span>
          </div>
        </div>

        {/* Inline Validation Error */}
        {validationError && (
          <div className="flex items-start gap-1.5 px-2.5 py-1.5 rounded bg-rose-500/10 border border-rose-500/30 text-rose-300 text-[11px]">
            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{validationError}</span>
          </div>
        )}

        {/* Submit Button */}
        <button
          type="submit"
          disabled={Boolean(validationError)}
          className={`w-full py-2.5 rounded font-bold text-xs tracking-wider uppercase flex items-center justify-center gap-1.5 transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
            side === 'BUY'
              ? 'bg-[#16a34a] hover:bg-[#15803d] text-white shadow-lg shadow-emerald-950/50'
              : 'bg-[#dc2626] hover:bg-[#b91c1c] text-white shadow-lg shadow-rose-950/50'
          }`}
        >
          <ShieldCheck className="w-4 h-4" />
          <span>
            Đặt lệnh {side === 'BUY' ? 'MUA' : 'BÁN'} {selectedSymbol}
          </span>
        </button>
      </form>
    </aside>
  );
};
