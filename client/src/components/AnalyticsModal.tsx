import React, { useMemo } from 'react';
import {
  AlertTriangle,
  Award,
  BarChart3,
  Brain,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AccountState, EmotionTag } from '../types/market';
import { formatPercent, formatVnd } from '../utils/hose';

interface AnalyticsModalProps {
  account: AccountState;
  valuation: {
    nav: number;
    totalPnl: number;
    totalPnlPct: number;
  };
  currentVnIndex: number;
  onClose: () => void;
}

const ALL_EMOTIONS: EmotionTag[] = [
  'Bình tĩnh',
  'FOMO',
  'Sợ hãi',
  'Tham lam',
  'Cay cú muốn gỡ',
  'Tự tin quá mức',
];

export const AnalyticsModal: React.FC<AnalyticsModalProps> = ({
  account,
  valuation,
  currentVnIndex,
  onClose,
}) => {
  // Build live Equity Curve vs VN-INDEX
  const equityCurve = useMemo(() => {
    const baseVn = account.initialVnIndex || currentVnIndex || 1278.45;
    const pts = [...account.equityHistory];
    const nowNavReturn =
      account.totalDeposited > 0
        ? Number((((valuation.nav - account.totalDeposited) / account.totalDeposited) * 100).toFixed(2))
        : 0;
    const nowVnReturn = baseVn > 0 ? Number((((currentVnIndex - baseVn) / baseVn) * 100).toFixed(2)) : 0;

    pts.push({
      timestamp: Date.now(),
      label: 'Hiện tại',
      nav: valuation.nav,
      navReturnPct: nowNavReturn,
      vnIndex: currentVnIndex,
      vnIndexReturnPct: nowVnReturn,
    });
    return pts;
  }, [account.equityHistory, account.initialVnIndex, account.totalDeposited, valuation.nav, currentVnIndex]);

  // Core Performance Metrics
  const stats = useMemo(() => {
    const sellTrades = account.trades.filter((t) => t.side === 'SELL' && t.realizedPnl !== undefined);
    const wins = sellTrades.filter((t) => (t.realizedPnl || 0) > 0);
    const losses = sellTrades.filter((t) => (t.realizedPnl || 0) < 0);

    const winRate = sellTrades.length > 0 ? Number(((wins.length / sellTrades.length) * 100).toFixed(1)) : 0;
    const grossProfit = wins.reduce((s, t) => s + (t.realizedPnl || 0), 0);
    const grossLoss = Math.abs(losses.reduce((s, t) => s + (t.realizedPnl || 0), 0));
    const profitFactor = grossLoss > 0 ? Number((grossProfit / grossLoss).toFixed(2)) : grossProfit > 0 ? 99 : 0;

    // Max Drawdown from equity curve
    let peak = account.totalDeposited || 1;
    let maxDrawdownPct = 0;
    for (const pt of equityCurve) {
      if (pt.nav > peak) peak = pt.nav;
      const dd = peak > 0 ? ((peak - pt.nav) / peak) * 100 : 0;
      if (dd > maxDrawdownPct) maxDrawdownPct = dd;
    }

    const totalFeesAndTax = account.trades.reduce((s, t) => s + t.fee + t.tax, 0);

    // Psychology P&L Breakdown
    const byEmotion = ALL_EMOTIONS.map((emotion) => {
      const allWithEm = account.trades.filter((t) => t.psychology.emotion === emotion);
      const closedWithEm = allWithEm.filter((t) => t.side === 'SELL' && t.realizedPnl !== undefined);
      const emWins = closedWithEm.filter((t) => (t.realizedPnl || 0) > 0).length;
      const pnl = closedWithEm.reduce((s, t) => s + (t.realizedPnl || 0), 0);
      return {
        emotion,
        totalOrders: allWithEm.length,
        closedCount: closedWithEm.length,
        winRate: closedWithEm.length > 0 ? Number(((emWins / closedWithEm.length) * 100).toFixed(0)) : 0,
        pnl,
      };
    });

    const worstEmotion = [...byEmotion]
      .filter((e) => e.pnl < 0)
      .sort((a, b) => a.pnl - b.pnl)[0];

    const bestEmotion = [...byEmotion]
      .filter((e) => e.pnl > 0)
      .sort((a, b) => b.pnl - a.pnl)[0];

    return {
      totalTrades: account.trades.length,
      closedTrades: sellTrades.length,
      winRate,
      profitFactor,
      maxDrawdownPct: Number(maxDrawdownPct.toFixed(2)),
      totalFeesAndTax,
      byEmotion,
      worstEmotion,
      bestEmotion,
    };
  }, [account.trades, account.totalDeposited, equityCurve]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-5xl max-h-[92vh] flex flex-col bg-[#111622] border border-[#2c3a54] rounded-lg shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3 bg-[#1a2233] border-b border-[#232e42] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <BarChart3 className="w-5 h-5 text-indigo-400" />
            <div>
              <h2 className="text-sm font-bold text-white">Thống kê Hiệu suất &amp; Phân tích Tâm lý Giao dịch</h2>
              <p className="text-[11px] text-slate-400">
                Đo lường Equity Curve so với VN-INDEX và phát hiện cảm xúc gây thua lỗ nhiều nhất
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1 rounded hover:bg-[#273349] text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* KPI Grid */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="bg-[#0e131d] border border-[#232e42] rounded-md p-3">
              <div className="text-[11px] text-slate-400 flex items-center gap-1">
                {valuation.totalPnl >= 0 ? (
                  <TrendingUp className="w-3.5 h-3.5 text-[#22c55e]" />
                ) : (
                  <TrendingDown className="w-3.5 h-3.5 text-[#ef4444]" />
                )}
                <span>Tổng Lãi/Lỗ (NAV)</span>
              </div>
              <div
                className={`text-lg font-mono font-bold mt-1 tabular-nums ${
                  valuation.totalPnl > 0
                    ? 'text-[#22c55e]'
                    : valuation.totalPnl < 0
                    ? 'text-[#ef4444]'
                    : 'text-[#facc15]'
                }`}
              >
                {formatVnd(valuation.totalPnl, true)}
              </div>
              <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                Tỷ suất: {formatPercent(valuation.totalPnlPct)}
              </div>
            </div>

            <div className="bg-[#0e131d] border border-[#232e42] rounded-md p-3">
              <div className="text-[11px] text-slate-400 flex items-center gap-1">
                <Award className="w-3.5 h-3.5 text-emerald-400" />
                <span>Tỷ lệ thắng (Win Rate)</span>
              </div>
              <div className="text-lg font-mono font-bold text-white mt-1">{stats.winRate}%</div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {stats.closedTrades} lệnh đóng / {stats.totalTrades} tổng giao dịch
              </div>
            </div>

            <div className="bg-[#0e131d] border border-[#232e42] rounded-md p-3">
              <div className="text-[11px] text-slate-400 flex items-center gap-1">
                <TrendingDown className="w-3.5 h-3.5 text-rose-400" />
                <span>Sụt giảm tối đa (Max DD)</span>
              </div>
              <div className="text-lg font-mono font-bold text-rose-400 mt-1">-{stats.maxDrawdownPct}%</div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                Profit Factor: <b className="text-slate-200">{stats.profitFactor}</b>
              </div>
            </div>

            <div className="bg-[#0e131d] border border-[#232e42] rounded-md p-3">
              <div className="text-[11px] text-slate-400">Tổng Phí &amp; Thuế đã trả</div>
              <div className="text-lg font-mono font-bold text-amber-300 mt-1">
                {formatVnd(stats.totalFeesAndTax)}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                Phí {(account.settings.feeRate * 100).toFixed(2)}% • Thuế bán {(account.settings.sellTaxRate * 100).toFixed(2)}%
              </div>
            </div>
          </div>

          {/* Psychology Alert Banner */}
          <div className="bg-gradient-to-r from-[#1a162b] to-[#141a2b] border border-fuchsia-500/30 rounded-md p-4 flex items-start gap-3">
            <Brain className="w-6 h-6 text-fuchsia-400 shrink-0 mt-0.5" />
            <div className="text-xs space-y-1">
              <div className="font-bold text-white text-sm">Chẩn đoán Tâm lý Thực chiến</div>
              {stats.worstEmotion ? (
                <p className="text-slate-300 leading-relaxed">
                  <AlertTriangle className="w-3.5 h-3.5 inline text-rose-400 mr-1 -mt-0.5" />
                  Trạng thái tâm lý khiến bạn mất nhiều tiền nhất là{' '}
                  <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 font-bold">
                    {stats.worstEmotion.emotion}
                  </span>{' '}
                  với mức lỗ chốt lệnh{' '}
                  <b className="font-mono text-[#ef4444]">{formatVnd(stats.worstEmotion.pnl)}</b> (Win rate:{' '}
                  {stats.worstEmotion.winRate}%). Hãy đặt quy tắc tạm nghỉ 15 phút mỗi khi nhận thấy cảm xúc này!
                </p>
              ) : stats.bestEmotion ? (
                <p className="text-slate-300 leading-relaxed">
                  Rất kỷ luật! Bạn chưa có trạng thái cảm xúc nào gây lỗ ròng. Trạng thái hiệu quả nhất của bạn là{' '}
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold">
                    {stats.bestEmotion.emotion}
                  </span>{' '}
                  mang lại <b className="font-mono text-[#22c55e]">{formatVnd(stats.bestEmotion.pnl, true)}</b>.
                </p>
              ) : (
                <p className="text-slate-400">
                  Hãy thực hiện thêm các lệnh Mua và chốt lời/cắt lỗ kèm gắn thẻ cảm xúc để hệ thống phân tích trạng thái tâm lý nào ảnh hưởng mạnh nhất tới tài khoản của bạn.
                </p>
              )}
            </div>
          </div>

          {/* Charts Grid: Equity Curve vs VN-INDEX & Emotion P&L */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Equity Curve */}
            <div className="bg-[#0e131d] border border-[#232e42] rounded-md p-3.5">
              <h3 className="text-xs font-bold text-slate-200 mb-3">
                Đường tăng trưởng tài sản (Equity Curve %) vs VN-INDEX (%)
              </h3>
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={equityCurve}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="label" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                    <YAxis
                      tick={{ fill: '#94a3b8', fontSize: 10 }}
                      tickFormatter={(v) => `${v}%`}
                      width={46}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#151b28',
                        borderColor: '#2c3a54',
                        fontSize: '11px',
                      }}
                      formatter={(val: number, name: string) => [`${val}%`, name]}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <ReferenceLine y={0} stroke="#475569" strokeDasharray="3 3" />
                    <Line
                      type="monotone"
                      dataKey="navReturnPct"
                      name="Tài khoản của bạn (%)"
                      stroke="#22c55e"
                      strokeWidth={2}
                      dot={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="vnIndexReturnPct"
                      name="VN-INDEX (%)"
                      stroke="#facc15"
                      strokeWidth={1.8}
                      strokeDasharray="4 2"
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* P&L by Emotion */}
            <div className="bg-[#0e131d] border border-[#232e42] rounded-md p-3.5">
              <h3 className="text-xs font-bold text-slate-200 mb-3">
                Lãi / Lỗ chốt lệnh theo Trạng thái Tâm lý (VND)
              </h3>
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stats.byEmotion} layout="vertical" margin={{ left: 10, right: 15 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis
                      type="number"
                      tick={{ fill: '#94a3b8', fontSize: 10 }}
                      tickFormatter={(v) => `${(v / 1_000_000).toFixed(1)}tr`}
                    />
                    <YAxis
                      type="category"
                      dataKey="emotion"
                      tick={{ fill: '#cbd5e1', fontSize: 10 }}
                      width={100}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#151b28',
                        borderColor: '#2c3a54',
                        fontSize: '11px',
                      }}
                      formatter={(val: number) => [formatVnd(val, true), 'Lãi/Lỗ chốt']}
                    />
                    <ReferenceLine x={0} stroke="#475569" />
                    <Bar dataKey="pnl" radius={[0, 4, 4, 0]}>
                      {stats.byEmotion.map((entry) => (
                        <Cell key={entry.emotion} fill={entry.pnl >= 0 ? '#22c55e' : '#ef4444'} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Emotion Breakdown Table */}
          <div className="bg-[#0e131d] border border-[#232e42] rounded-md overflow-hidden">
            <div className="px-3.5 py-2 bg-[#151b28] border-b border-[#232e42] text-xs font-bold text-slate-200">
              Bảng chi tiết Hiệu suất theo Tâm lý
            </div>
            <table className="w-full text-xs font-mono tabular-nums">
              <thead className="bg-[#1a2233] text-slate-400 font-sans text-[11px]">
                <tr>
                  <th className="px-3 py-2 text-left">Trạng thái tâm lý</th>
                  <th className="px-3 py-2 text-right">Tổng số lệnh</th>
                  <th className="px-3 py-2 text-right">Số lệnh đã chốt (Bán)</th>
                  <th className="px-3 py-2 text-right">Tỷ lệ thắng</th>
                  <th className="px-3 py-2 text-right">Tổng Lãi / Lỗ (VND)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1b2333]">
                {stats.byEmotion.map((row) => (
                  <tr key={row.emotion} className="hover:bg-[#151d2e]">
                    <td className="px-3 py-2 font-sans font-semibold text-slate-200">{row.emotion}</td>
                    <td className="px-3 py-2 text-right text-slate-300">{row.totalOrders}</td>
                    <td className="px-3 py-2 text-right text-slate-300">{row.closedCount}</td>
                    <td className="px-3 py-2 text-right text-slate-200">
                      {row.closedCount > 0 ? `${row.winRate}%` : '-'}
                    </td>
                    <td
                      className={`px-3 py-2 text-right font-bold ${
                        row.pnl > 0 ? 'text-[#22c55e]' : row.pnl < 0 ? 'text-[#ef4444]' : 'text-slate-400'
                      }`}
                    >
                      {row.closedCount > 0 ? formatVnd(row.pnl, true) : '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
