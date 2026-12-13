import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Briefcase,
  Check,
  Edit3,
  FastForward,
  ListOrdered,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AccountState,
  EmotionTag,
  Order,
  OrderSide,
  StockQuote,
} from '../types/market';
import { computeHoldingBreakdown } from '../store/useTradingStore';
import {
  formatDateTimeVN,
  formatPercent,
  formatPriceBoard,
  formatTimeVN,
  formatVnd,
  getPriceColorClass,
} from '../utils/hose';

interface PortfolioTabsProps {
  account: AccountState;
  stocks: Record<string, StockQuote>;
  valuation: {
    nav: number;
    availableCash: number;
    lockedCash: number;
    stockMarketValue: number;
    unrealizedPnl: number;
    unrealizedPnlPct: number;
  };
  onSelectSymbol: (symbol: string) => void;
  onQuickSell: (symbol: string, price: number, side: OrderSide) => void;
  onCancelOrder: (orderId: string) => void;
  onModifyOrder: (orderId: string, newPrice: number, newQty: number) => { ok: boolean; error?: string };
  onAdvanceDay: () => void;
}

type TabKey = 'HOLDINGS' | 'ORDERS' | 'JOURNAL';
type OrderSubFilter = 'ALL' | 'PENDING' | 'MATCHED' | 'CANCELLED';

const EMOTION_BADGE: Record<EmotionTag, string> = {
  'Bình tĩnh': 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  FOMO: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  'Sợ hãi': 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  'Tham lam': 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/30',
  'Cay cú muốn gỡ': 'bg-rose-500/20 text-rose-300 border-rose-500/40',
  'Tự tin quá mức': 'bg-orange-500/15 text-orange-300 border-orange-500/30',
};

export const PortfolioTabs: React.FC<PortfolioTabsProps> = ({
  account,
  stocks,
  valuation,
  onSelectSymbol,
  onQuickSell,
  onCancelOrder,
  onModifyOrder,
  onAdvanceDay,
}) => {
  const [activeTab, setActiveTab] = useState<TabKey>('HOLDINGS');
  const [orderFilter, setOrderFilter] = useState<OrderSubFilter>('ALL');
  const [emotionFilter, setEmotionFilter] = useState<string>('ALL');

  // Inline order modification state
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [editPrice, setEditPrice] = useState<number>(0);
  const [editQty, setEditQty] = useState<number>(0);

  const holdingsRows = useMemo(() => {
    return Object.values(account.holdings)
      .map((h) => {
        const b = computeHoldingBreakdown(
          h,
          account.settings.tPlusEnabled,
          account.virtualDayOffset,
          account.orders,
          h.symbol
        );
        const quote = stocks[h.symbol];
        const marketPrice = quote?.matchPrice || quote?.refPrice || h.avgCost;
        const marketValue = b.total * marketPrice;
        const costValue = b.total * h.avgCost;
        const pnl = Math.round(marketValue - costValue);
        const pnlPct = costValue > 0 ? Number(((pnl / costValue) * 100).toFixed(2)) : 0;
        return { holding: h, quote, marketPrice, marketValue, pnl, pnlPct, ...b };
      })
      .filter((r) => r.total > 0)
      .sort((a, b) => b.marketValue - a.marketValue);
  }, [account.holdings, account.settings.tPlusEnabled, account.virtualDayOffset, account.orders, stocks]);

  const pendingCount = useMemo(
    () => account.orders.filter((o) => o.status === 'PENDING').length,
    [account.orders]
  );

  const filteredOrders = useMemo(() => {
    if (orderFilter === 'ALL') return account.orders;
    return account.orders.filter((o) => o.status === orderFilter);
  }, [account.orders, orderFilter]);

  const filteredTrades = useMemo(() => {
    if (emotionFilter === 'ALL') return account.trades;
    return account.trades.filter((t) => t.psychology.emotion === emotionFilter);
  }, [account.trades, emotionFilter]);

  const startEdit = (ord: Order) => {
    setEditingOrderId(ord.id);
    setEditPrice(ord.price);
    setEditQty(ord.qty);
  };

  const commitEdit = (ordId: string) => {
    const res = onModifyOrder(ordId, editPrice, editQty);
    if (res.ok) setEditingOrderId(null);
  };

  const hasPendingSettlement = holdingsRows.some((r) => r.t0 + r.t1 + r.t2 > 0);

  return (
    <section className="flex flex-col bg-[#111622] border border-[#232e42] rounded-md overflow-hidden h-full">
      {/* Tabs Header */}
      <div className="flex items-center justify-between px-2.5 py-1.5 bg-[#151b28] border-b border-[#232e42] gap-2 shrink-0 flex-wrap">
        <div className="flex items-center gap-1">
          <button
            onClick={() => setActiveTab('HOLDINGS')}
            className={`px-2.5 py-1 rounded text-xs font-semibold flex items-center gap-1.5 transition-colors ${
              activeTab === 'HOLDINGS'
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                : 'text-slate-400 hover:text-slate-200 hover:bg-[#1d273b]'
            }`}
          >
            <Briefcase className="w-3.5 h-3.5" />
            <span>Danh mục ({holdingsRows.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('ORDERS')}
            className={`px-2.5 py-1 rounded text-xs font-semibold flex items-center gap-1.5 transition-colors ${
              activeTab === 'ORDERS'
                ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                : 'text-slate-400 hover:text-slate-200 hover:bg-[#1d273b]'
            }`}
          >
            <ListOrdered className="w-3.5 h-3.5" />
            <span>Sổ lệnh trong ngày</span>
            {pendingCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-amber-500/25 text-amber-300 font-mono text-[10px]">
                {pendingCount} chờ
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('JOURNAL')}
            className={`px-2.5 py-1 rounded text-xs font-semibold flex items-center gap-1.5 transition-colors ${
              activeTab === 'JOURNAL'
                ? 'bg-fuchsia-500/20 text-fuchsia-300 border border-fuchsia-500/40'
                : 'text-slate-400 hover:text-slate-200 hover:bg-[#1d273b]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Lịch sử &amp; Nhật ký tâm lý ({account.trades.length})</span>
          </button>
        </div>

        {/* Right contextual info / controls */}
        <div className="flex items-center gap-3 text-[11px]">
          {activeTab === 'HOLDINGS' && (
            <>
              <div className="hidden md:flex items-center gap-3 font-mono tabular-nums">
                <span className="text-slate-400">
                  GT Cổ phiếu: <b className="text-slate-200">{formatVnd(valuation.stockMarketValue)}</b>
                </span>
                <span className="text-slate-400">
                  Lãi/Lỗ DM:{' '}
                  <b
                    className={
                      valuation.unrealizedPnl > 0
                        ? 'text-[#22c55e]'
                        : valuation.unrealizedPnl < 0
                        ? 'text-[#ef4444]'
                        : 'text-[#facc15]'
                    }
                  >
                    {formatVnd(valuation.unrealizedPnl, true)} ({formatPercent(valuation.unrealizedPnlPct)})
                  </b>
                </span>
              </div>

              {account.settings.tPlusEnabled && hasPendingSettlement && (
                <button
                  onClick={onAdvanceDay}
                  title="Tua nhanh 1 ngày giao dịch để kiểm thử chu kỳ hàng về T0 → T1 → T2 → Khả dụng"
                  className="flex items-center gap-1 px-2 py-1 rounded bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-300 text-[11px] font-medium"
                >
                  <FastForward className="w-3 h-3" />
                  <span>+1 ngày GD (T+)</span>
                </button>
              )}
            </>
          )}

          {activeTab === 'ORDERS' && (
            <div className="flex items-center gap-1">
              {(
                [
                  ['ALL', 'Tất cả'],
                  ['PENDING', 'Chờ khớp'],
                  ['MATCHED', 'Đã khớp'],
                  ['CANCELLED', 'Đã hủy'],
                ] as [OrderSubFilter, string][]
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  onClick={() => setOrderFilter(k)}
                  className={`px-2 py-0.5 rounded text-[11px] ${
                    orderFilter === k
                      ? 'bg-[#24314a] text-white font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          )}

          {activeTab === 'JOURNAL' && (
            <select
              value={emotionFilter}
              onChange={(e) => setEmotionFilter(e.target.value)}
              className="bg-[#0b0e14] border border-[#2a364d] rounded px-2 py-0.5 text-[11px] text-slate-200 focus:outline-none"
            >
              <option value="ALL">Tất cả tâm lý</option>
              {Object.keys(EMOTION_BADGE).map((em) => (
                <option key={em} value={em}>
                  {em}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-auto">
        {activeTab === 'HOLDINGS' && (
          <table className="w-full text-[11px] font-mono tabular-nums border-collapse">
            <thead className="sticky top-0 bg-[#1a2233] text-slate-400 font-sans text-[10px] border-b border-[#273349]">
              <tr>
                <th className="px-2.5 py-1.5 text-left">Mã CK</th>
                <th className="px-2 py-1.5 text-right">Tổng KL</th>
                <th className="px-2 py-1.5 text-right text-emerald-300">Khả dụng</th>
                <th className="px-2 py-1.5 text-right text-amber-300">Chờ về (T0 / T1 / T2)</th>
                <th className="px-2 py-1.5 text-right">Giá vốn TB</th>
                <th className="px-2 py-1.5 text-right">Giá thị trường</th>
                <th className="px-2 py-1.5 text-right">Giá trị TT</th>
                <th className="px-2 py-1.5 text-right">Lãi/Lỗ tạm tính</th>
                <th className="px-2 py-1.5 text-right">% Lãi/Lỗ</th>
                <th className="px-2.5 py-1.5 text-center">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1b2333]">
              {holdingsRows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-6 text-center text-slate-500 font-sans text-xs">
                    Danh mục đang trống. Hãy chọn mã trên bảng điện hoặc click bước giá Bán 1 để đặt lệnh Mua đầu tiên!
                  </td>
                </tr>
              ) : (
                holdingsRows.map((row) => {
                  const pnlColor =
                    row.pnl > 0 ? 'text-[#22c55e]' : row.pnl < 0 ? 'text-[#ef4444]' : 'text-[#facc15]';
                  const mktColor = row.quote
                    ? getPriceColorClass(row.marketPrice, row.quote.refPrice, row.quote.ceiling, row.quote.floor)
                    : 'text-slate-200';
                  return (
                    <tr
                      key={row.holding.symbol}
                      onClick={() => onSelectSymbol(row.holding.symbol)}
                      className="hover:bg-[#1a2336] cursor-pointer"
                    >
                      <td className="px-2.5 py-1.5 font-bold text-white">{row.holding.symbol}</td>
                      <td className="px-2 py-1.5 text-right text-slate-200 font-semibold">
                        {row.total.toLocaleString('en-US')}
                      </td>
                      <td className="px-2 py-1.5 text-right text-emerald-400 font-bold">
                        {row.available.toLocaleString('en-US')}
                        {row.lockedForSell > 0 && (
                          <span className="text-[10px] text-amber-400 ml-1">(-{row.lockedForSell})</span>
                        )}
                      </td>
                      <td className="px-2 py-1.5 text-right text-amber-300/90">
                        {row.t0 + row.t1 + row.t2 > 0
                          ? `${row.t0.toLocaleString()} / ${row.t1.toLocaleString()} / ${row.t2.toLocaleString()}`
                          : '0 / 0 / 0'}
                      </td>
                      <td className="px-2 py-1.5 text-right text-slate-300">
                        {formatPriceBoard(row.holding.avgCost)}
                      </td>
                      <td className={`px-2 py-1.5 text-right font-bold ${mktColor}`}>
                        {formatPriceBoard(row.marketPrice)}
                      </td>
                      <td className="px-2 py-1.5 text-right text-slate-200">
                        {formatVnd(row.marketValue)}
                      </td>
                      <td className={`px-2 py-1.5 text-right font-bold ${pnlColor}`}>
                        {formatVnd(row.pnl, true)}
                      </td>
                      <td className={`px-2 py-1.5 text-right font-bold ${pnlColor}`}>
                        {formatPercent(row.pnlPct)}
                      </td>
                      <td className="px-2.5 py-1.5 text-center">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onQuickSell(
                              row.holding.symbol,
                              row.quote?.bids[0]?.price || row.marketPrice,
                              'SELL'
                            );
                          }}
                          disabled={row.available < 100}
                          className="px-2 py-0.5 rounded text-[10px] font-sans font-bold bg-rose-600/25 hover:bg-rose-600/45 disabled:opacity-35 text-rose-300 border border-rose-500/40"
                        >
                          Bán nhanh
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        )}

        {activeTab === 'ORDERS' && (
          <table className="w-full text-[11px] font-mono tabular-nums border-collapse">
            <thead className="sticky top-0 bg-[#1a2233] text-slate-400 font-sans text-[10px] border-b border-[#273349]">
              <tr>
                <th className="px-2.5 py-1.5 text-left">Thời gian</th>
                <th className="px-2 py-1.5 text-left">Mã CK</th>
                <th className="px-2 py-1.5 text-center">Lệnh</th>
                <th className="px-2 py-1.5 text-center">Loại</th>
                <th className="px-2 py-1.5 text-right">Giá đặt</th>
                <th className="px-2 py-1.5 text-right">Giá khớp</th>
                <th className="px-2 py-1.5 text-right">KL đặt</th>
                <th className="px-2 py-1.5 text-center">Trạng thái</th>
                <th className="px-2 py-1.5 text-left">Tâm lý</th>
                <th className="px-2.5 py-1.5 text-center">Hành động</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1b2333]">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-6 text-center text-slate-500 font-sans text-xs">
                    Chưa có lệnh nào trong sổ lệnh.
                  </td>
                </tr>
              ) : (
                filteredOrders.map((ord) => {
                  const isEditing = editingOrderId === ord.id;
                  return (
                    <tr key={ord.id} className="hover:bg-[#1a2336]">
                      <td className="px-2.5 py-1.5 text-slate-400">{formatTimeVN(ord.createdAt)}</td>
                      <td
                        onClick={() => onSelectSymbol(ord.symbol)}
                        className="px-2 py-1.5 font-bold text-white cursor-pointer hover:underline"
                      >
                        {ord.symbol}
                      </td>
                      <td className="px-2 py-1.5 text-center">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-sans font-bold ${
                            ord.side === 'BUY'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-rose-500/20 text-rose-300'
                          }`}
                        >
                          {ord.side === 'BUY' ? 'MUA' : 'BÁN'}
                        </span>
                      </td>
                      <td className="px-2 py-1.5 text-center text-sky-300 font-semibold">{ord.type}</td>
                      <td className="px-2 py-1.5 text-right">
                        {isEditing ? (
                          <input
                            type="number"
                            step={50}
                            value={editPrice}
                            onChange={(e) => setEditPrice(Number(e.target.value))}
                            className="w-20 bg-[#0b0e14] border border-sky-400 rounded px-1 py-0.5 text-right text-white"
                          />
                        ) : ord.type === 'LO' ? (
                          formatPriceBoard(ord.price)
                        ) : (
                          ord.type
                        )}
                      </td>
                      <td className="px-2 py-1.5 text-right text-slate-200 font-bold">
                        {ord.matchedPrice ? formatPriceBoard(ord.matchedPrice) : '-'}
                      </td>
                      <td className="px-2 py-1.5 text-right">
                        {isEditing ? (
                          <input
                            type="number"
                            step={100}
                            value={editQty}
                            onChange={(e) => setEditQty(Number(e.target.value))}
                            className="w-20 bg-[#0b0e14] border border-sky-400 rounded px-1 py-0.5 text-right text-white"
                          />
                        ) : (
                          ord.qty.toLocaleString('en-US')
                        )}
                      </td>
                      <td className="px-2 py-1.5 text-center font-sans">
                        {ord.status === 'PENDING' && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-semibold">
                            Chờ khớp
                          </span>
                        )}
                        {ord.status === 'MATCHED' && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-semibold">
                            Đã khớp
                          </span>
                        )}
                        {ord.status === 'CANCELLED' && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-700/60 text-slate-400 text-[10px] font-semibold">
                            Đã hủy
                          </span>
                        )}
                      </td>
                      <td className="px-2 py-1.5 font-sans">
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[10px] ${
                            EMOTION_BADGE[ord.psychology.emotion]
                          }`}
                        >
                          {ord.psychology.emotion}
                        </span>
                      </td>
                      <td className="px-2.5 py-1.5 text-center">
                        {ord.status === 'PENDING' ? (
                          isEditing ? (
                            <div className="flex items-center justify-center gap-1">
                              <button
                                onClick={() => commitEdit(ord.id)}
                                title="Lưu sửa lệnh"
                                className="p-1 rounded bg-emerald-600/30 hover:bg-emerald-600/50 text-emerald-300"
                              >
                                <Check className="w-3 h-3" />
                              </button>
                              <button
                                onClick={() => setEditingOrderId(null)}
                                title="Hủy thao tác sửa"
                                className="p-1 rounded bg-slate-700 hover:bg-slate-600 text-slate-300"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center justify-center gap-1.5">
                              {ord.type === 'LO' && (
                                <button
                                  onClick={() => startEdit(ord)}
                                  title="Sửa giá / khối lượng"
                                  className="px-1.5 py-0.5 rounded bg-sky-500/20 hover:bg-sky-500/35 text-sky-300 font-sans text-[10px] flex items-center gap-0.5"
                                >
                                  <Edit3 className="w-3 h-3" /> Sửa
                                </button>
                              )}
                              <button
                                onClick={() => onCancelOrder(ord.id)}
                                title="Hủy lệnh chờ"
                                className="px-1.5 py-0.5 rounded bg-rose-500/20 hover:bg-rose-500/35 text-rose-300 font-sans text-[10px] flex items-center gap-0.5"
                              >
                                <Trash2 className="w-3 h-3" /> Hủy
                              </button>
                            </div>
                          )
                        ) : (
                          <span className="text-slate-600">-</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        )}

        {activeTab === 'JOURNAL' && (
          <table className="w-full text-[11px] font-mono tabular-nums border-collapse">
            <thead className="sticky top-0 bg-[#1a2233] text-slate-400 font-sans text-[10px] border-b border-[#273349]">
              <tr>
                <th className="px-2.5 py-1.5 text-left">Thời gian</th>
                <th className="px-2 py-1.5 text-left">Mã CK</th>
                <th className="px-2 py-1.5 text-center">Loại</th>
                <th className="px-2 py-1.5 text-right">Giá khớp</th>
                <th className="px-2 py-1.5 text-right">KL</th>
                <th className="px-2 py-1.5 text-right">Phí + Thuế</th>
                <th className="px-2 py-1.5 text-right">Lãi/Lỗ chốt</th>
                <th className="px-2 py-1.5 text-left">Tâm lý</th>
                <th className="px-2 py-1.5 text-left">Lý do &amp; Ghi chú</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1b2333]">
              {filteredTrades.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-6 text-center text-slate-500 font-sans text-xs">
                    Chưa có giao dịch khớp lệnh nào được ghi nhận.
                  </td>
                </tr>
              ) : (
                filteredTrades.map((t) => {
                  const pnlColor =
                    t.realizedPnl === undefined
                      ? 'text-slate-500'
                      : t.realizedPnl > 0
                      ? 'text-[#22c55e]'
                      : t.realizedPnl < 0
                      ? 'text-[#ef4444]'
                      : 'text-[#facc15]';

                  return (
                    <tr key={t.id} className="hover:bg-[#1a2336]">
                      <td className="px-2.5 py-1.5 text-slate-400">{formatDateTimeVN(t.executedAt)}</td>
                      <td className="px-2 py-1.5 font-bold text-white">{t.symbol}</td>
                      <td className="px-2 py-1.5 text-center">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-sans font-bold ${
                            t.side === 'BUY'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-rose-500/20 text-rose-300'
                          }`}
                        >
                          {t.side === 'BUY' ? 'MUA' : 'BÁN'} {t.type}
                        </span>
                      </td>
                      <td className="px-2 py-1.5 text-right text-slate-200 font-semibold">
                        {formatPriceBoard(t.price)}
                      </td>
                      <td className="px-2 py-1.5 text-right text-slate-200">{t.qty.toLocaleString('en-US')}</td>
                      <td className="px-2 py-1.5 text-right text-slate-400">
                        {formatVnd(t.fee + t.tax)}
                      </td>
                      <td className={`px-2 py-1.5 text-right font-bold ${pnlColor}`}>
                        {t.realizedPnl !== undefined
                          ? `${formatVnd(t.realizedPnl, true)} (${formatPercent(t.realizedPnlPercent || 0)})`
                          : '-'}
                      </td>
                      <td className="px-2 py-1.5 font-sans">
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[10px] ${
                            EMOTION_BADGE[t.psychology.emotion]
                          }`}
                        >
                          {t.psychology.emotion}
                        </span>
                      </td>
                      <td className="px-2 py-1.5 font-sans text-slate-300 max-w-[260px] truncate" title={t.psychology.note || t.psychology.reason}>
                        <span className="font-medium text-indigo-300">{t.psychology.reason}</span>
                        {t.psychology.note && (
                          <span className="text-slate-400"> — {t.psychology.note}</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
};
