import React from 'react';
import {
  Activity,
  BarChart3,
  Clock,
  PauseCircle,
  PlayCircle,
  Settings,
  TrendingDown,
  TrendingUp,
  Wallet,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { MarketIndex, MarketStatus } from '../types/market';
import { formatBillionVnd, formatPercent, formatVnd } from '../utils/hose';

interface HeaderTickerProps {
  indices: Record<string, MarketIndex>;
  marketStatus: MarketStatus;
  wsConnected: boolean;
  dataSource: string;
  simulationMode: boolean;
  onToggleSimulation: () => void;
  valuation: {
    nav: number;
    availableCash: number;
    totalPnl: number;
    totalPnlPct: number;
  };
  tPlusEnabled: boolean;
  onOpenAnalytics: () => void;
  onOpenSettings: () => void;
}

const INDEX_ORDER = ['VNINDEX', 'VN30', 'HNXIndex', 'HNXUpcomIndex'];

function MiniSparkline({ data, isUp, isFlat }: { data: number[]; isUp: boolean; isFlat: boolean }) {
  if (!data || data.length < 2) return null;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const w = 52;
  const h = 20;
  const pts = data
    .map((v, i) => {
      const x = (i / (data.length - 1)) * w;
      const y = h - ((v - min) / range) * (h - 4) - 2;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const stroke = isFlat ? '#facc15' : isUp ? '#22c55e' : '#ef4444';
  return (
    <svg width={w} height={h} className="overflow-visible shrink-0 opacity-90">
      <polyline fill="none" stroke={stroke} strokeWidth="1.5" points={pts} />
    </svg>
  );
}

export const HeaderTicker: React.FC<HeaderTickerProps> = ({
  indices,
  marketStatus,
  wsConnected,
  dataSource,
  simulationMode,
  onToggleSimulation,
  valuation,
  tPlusEnabled,
  onOpenAnalytics,
  onOpenSettings,
}) => {
  const isPnlUp = valuation.totalPnl > 0;
  const isPnlDown = valuation.totalPnl < 0;
  const pnlColor = isPnlUp ? 'text-[#22c55e]' : isPnlDown ? 'text-[#ef4444]' : 'text-[#facc15]';

  const statusBadge = (() => {
    if (simulationMode) {
      return {
        dot: 'bg-fuchsia-400 animate-pulse',
        text: 'text-fuchsia-300',
        bg: 'bg-fuchsia-500/15 border-fuchsia-500/40',
        label: 'Mô phỏng ngoài giờ',
      };
    }
    if (marketStatus.status === 'TRADING') {
      return {
        dot: 'bg-emerald-400 animate-pulse',
        text: 'text-emerald-300',
        bg: 'bg-emerald-500/15 border-emerald-500/40',
        label: marketStatus.label,
      };
    }
    if (marketStatus.status === 'LUNCH_BREAK') {
      return {
        dot: 'bg-amber-400',
        text: 'text-amber-300',
        bg: 'bg-amber-500/15 border-amber-500/40',
        label: 'Nghỉ trưa',
      };
    }
    return {
      dot: 'bg-slate-400',
      text: 'text-slate-300',
      bg: 'bg-slate-700/40 border-slate-600/60',
      label: marketStatus.label,
    };
  })();

  return (
    <header className="bg-[#111622] border-b border-[#232e42] select-none shrink-0">
      {/* Row 1: Brand + Live NAV/P&L Psychology Ticker + Mode Controls */}
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-[#1d2638] gap-3 flex-wrap">
        {/* Brand & Market Status */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded bg-gradient-to-br from-rose-600 to-red-700 flex items-center justify-center font-bold text-white text-xs tracking-tighter shadow-sm">
              iB
            </div>
            <div className="leading-tight">
              <div className="text-xs font-bold text-white tracking-wide flex items-center gap-1.5">
                iBOARD <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400">HOSE SIM</span>
              </div>
              <div className="text-[10px] text-slate-400 flex items-center gap-1.5">
                <Clock className="w-2.5 h-2.5" />
                <span className="font-mono">{marketStatus.vnTime} ICT</span>
                <span className="text-slate-600">•</span>
                <span className="flex items-center gap-1">
                  {wsConnected ? (
                    <Wifi className="w-2.5 h-2.5 text-emerald-400" />
                  ) : (
                    <WifiOff className="w-2.5 h-2.5 text-amber-400" />
                  )}
                  <span>
                    {dataSource === 'SSI_LIVE'
                      ? 'SSI Real-time'
                      : dataSource === 'SIM_ANCHORED_SSI'
                      ? 'Mô phỏng (Gốc SSI)'
                      : 'Local Sim'}
                  </span>
                </span>
              </div>
            </div>
          </div>

          <div className={`flex items-center gap-1.5 px-2 py-1 rounded border text-[11px] font-medium ${statusBadge.bg} ${statusBadge.text}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${statusBadge.dot}`} />
            <span>{statusBadge.label}</span>
          </div>

          <span
            className={`hidden xl:inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold border ${
              tPlusEnabled
                ? 'bg-sky-500/10 border-sky-500/30 text-sky-300'
                : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
            }`}
          >
            {tPlusEnabled ? 'Chuẩn T+2.5' : 'Lướt sóng T+0'}
          </span>
        </div>

        {/* Center: Prominent Real-Time NAV & P&L for Trading Psychology */}
        <div className="flex items-center gap-4 bg-[#0b0e14] border border-[#232e42] rounded-md px-3 py-1">
          <div className="flex items-center gap-2">
            <Wallet className="w-3.5 h-3.5 text-sky-400" />
            <div>
              <div className="text-[10px] text-slate-400 uppercase tracking-wider leading-none">Tổng tài sản ròng (NAV)</div>
              <div className="text-sm font-mono font-bold text-white tabular-nums leading-tight mt-0.5">
                {formatVnd(valuation.nav)}
              </div>
            </div>
          </div>

          <div className="h-6 w-px bg-[#232e42]" />

          <div>
            <div className="text-[10px] text-slate-400 uppercase tracking-wider leading-none">Tổng Lãi / Lỗ (P&amp;L)</div>
            <div className={`text-sm font-mono font-bold tabular-nums leading-tight mt-0.5 flex items-center gap-1.5 ${pnlColor}`}>
              {isPnlUp ? (
                <TrendingUp className="w-3.5 h-3.5" />
              ) : isPnlDown ? (
                <TrendingDown className="w-3.5 h-3.5" />
              ) : (
                <Activity className="w-3.5 h-3.5" />
              )}
              <span>{formatVnd(valuation.totalPnl, true)}</span>
              <span className="text-xs px-1 rounded bg-white/5">({formatPercent(valuation.totalPnlPct)})</span>
            </div>
          </div>

          <div className="hidden lg:block h-6 w-px bg-[#232e42]" />

          <div className="hidden lg:block">
            <div className="text-[10px] text-slate-400 uppercase tracking-wider leading-none">Sức mua khả dụng</div>
            <div className="text-xs font-mono font-semibold text-emerald-300 tabular-nums leading-tight mt-0.5">
              {formatVnd(valuation.availableCash)}
            </div>
          </div>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-2">
          <button
            onClick={onToggleSimulation}
            title="Bật chế độ mô phỏng biến động giá từ giá đóng cửa thật gần nhất để luyện tập buổi tối hoặc cuối tuần"
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium border transition-all ${
              simulationMode
                ? 'bg-fuchsia-600/25 border-fuchsia-500 text-fuchsia-200 hover:bg-fuchsia-600/35 shadow-sm shadow-fuchsia-900/40'
                : 'bg-[#1a2233] border-[#2c3a54] text-slate-300 hover:border-slate-400 hover:text-white'
            }`}
          >
            {simulationMode ? <PauseCircle className="w-3.5 h-3.5 text-fuchsia-400" /> : <PlayCircle className="w-3.5 h-3.5 text-emerald-400" />}
            <span>{simulationMode ? 'Đang mô phỏng ngoài giờ' : 'Mô phỏng ngoài giờ'}</span>
          </button>

          <button
            onClick={onOpenAnalytics}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium bg-indigo-600/20 border border-indigo-500/40 text-indigo-200 hover:bg-indigo-600/35 transition-colors"
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Hiệu suất &amp; Tâm lý</span>
          </button>

          <button
            onClick={onOpenSettings}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium bg-[#1a2233] border border-[#2c3a54] text-slate-200 hover:bg-[#222d42] transition-colors"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Tài khoản</span>
          </button>
        </div>
      </div>

      {/* Row 2: 4 Market Index Cards (SSI iBoard style) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-x divide-[#1f293c] bg-[#0e131d]">
        {INDEX_ORDER.map((id) => {
          const idx = indices[id];
          if (!idx) return null;
          const isUp = idx.change > 0;
          const isFlat = idx.change === 0;
          const colorClass = isFlat ? 'text-[#facc15]' : isUp ? 'text-[#22c55e]' : 'text-[#ef4444]';
          const arrow = isFlat ? '■' : isUp ? '▲' : '▼';

          return (
            <div key={id} className="px-3 py-1.5 flex items-center justify-between gap-2 hover:bg-[#141b29] transition-colors">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold text-slate-200 tracking-wide">{idx.name}</span>
                  <span className={`text-xs font-mono font-bold tabular-nums ${colorClass}`}>
                    {idx.value.toFixed(2)}
                  </span>
                  <span className={`text-[11px] font-mono tabular-nums ${colorClass}`}>
                    {arrow} {idx.change > 0 ? '+' : ''}
                    {idx.change.toFixed(2)} ({formatPercent(idx.changePercent)})
                  </span>
                </div>
                <div className="flex items-center gap-2.5 mt-0.5 text-[10px] text-slate-400 font-mono tabular-nums">
                  <span>GTGD: <b className="text-slate-200">{formatBillionVnd(idx.totalValue)}</b></span>
                  <span className="flex items-center gap-1.5">
                    <span className="text-[#22c55e]" title="Mã tăng">▲{idx.advances}</span>
                    {idx.ceiling > 0 && <span className="text-[#d946ef]" title="Mã trần">({idx.ceiling})</span>}
                    <span className="text-[#facc15]" title="Tham chiếu">■{idx.nochanges}</span>
                    <span className="text-[#ef4444]" title="Mã giảm">▼{idx.declines}</span>
                    {idx.floor > 0 && <span className="text-[#06b6d4]" title="Mã sàn">({idx.floor})</span>}
                  </span>
                </div>
              </div>
              <MiniSparkline data={idx.history} isUp={isUp} isFlat={isFlat} />
            </div>
          );
        })}
      </div>
    </header>
  );
};
