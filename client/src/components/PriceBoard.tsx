import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Search, Star, X } from 'lucide-react';
import type { OrderSide, StockQuote, StockSearchResult } from '../types/market';
import {
  formatChangeBoard,
  formatPercent,
  formatPriceBoard,
  formatVolBoard,
  getPriceColorClass,
  getPriceTone,
} from '../utils/hose';
import { marketDataService } from '../services/marketDataService';

interface PriceBoardProps {
  stocks: Record<string, StockQuote>;
  groups: Record<string, string[]>;
  selectedSymbol: string;
  holdingSymbols: string[];
  onSelectSymbol: (symbol: string) => void;
  onClickPrice: (symbol: string, priceVnd: number, suggestedSide?: OrderSide) => void;
  onAddWatchSymbol: (symbol: string) => void;
}

interface FlashState {
  [key: string]: { cls: string; seq: number };
}

export const PriceBoard: React.FC<PriceBoardProps> = ({
  stocks,
  groups,
  selectedSymbol,
  holdingSymbols,
  onSelectSymbol,
  onClickPrice,
  onAddWatchSymbol,
}) => {
  const [activeGroup, setActiveGroup] = useState<string>('VN30');
  const [customWatchlist, setCustomWatchlist] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<StockSearchResult[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);

  // Track previous values for flash highlight animations
  const prevStocksRef = useRef<Record<string, StockQuote>>({});
  const [flashes, setFlashes] = useState<FlashState>({});
  const flashSeqRef = useRef(0);

  // Live HOSE stock search
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const res = await marketDataService.searchStocks(q);
      if (!cancelled) setSearchResults(res);
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery]);

  // Compute displayed stock rows
  const displaySymbols = useMemo(() => {
    let base: string[] = [];
    if (activeGroup === 'DANH_MUC') {
      base = holdingSymbols;
    } else {
      base = groups[activeGroup] || groups.VN30 || [];
    }
    const merged = Array.from(new Set([...customWatchlist, ...base]));
    return merged.filter((sym) => Boolean(stocks[sym]));
  }, [activeGroup, groups, holdingSymbols, customWatchlist, stocks]);

  // Detect cell-level changes and trigger SSI flash highlight
  useEffect(() => {
    const prevMap = prevStocksRef.current;
    const nextFlashes: FlashState = {};
    let hasChanges = false;

    for (const sym of displaySymbols) {
      const cur = stocks[sym];
      const prev = prevMap[sym];
      if (!cur || !prev) continue;

      const toneClass = (price: number) => {
        const tone = getPriceTone(price, cur.refPrice, cur.ceiling, cur.floor);
        if (tone === 'ceil') return 'animate-flash-ceil';
        if (tone === 'floor') return 'animate-flash-floor';
        if (tone === 'up') return 'animate-flash-up';
        if (tone === 'down') return 'animate-flash-down';
        return 'animate-flash-ref';
      };

      const mark = (field: string, cls: string) => {
        flashSeqRef.current += 1;
        nextFlashes[`${sym}_${field}`] = { cls, seq: flashSeqRef.current };
        hasChanges = true;
      };

      if (cur.matchPrice !== prev.matchPrice) {
        mark('match', toneClass(cur.matchPrice));
      } else if (cur.matchVol !== prev.matchVol || cur.totalVol !== prev.totalVol) {
        mark('matchVol', 'animate-flash-vol');
      }

      if (cur.totalVol !== prev.totalVol) mark('totalVol', 'animate-flash-vol');

      for (let i = 0; i < 3; i++) {
        if (cur.bids[i]?.price !== prev.bids[i]?.price) {
          mark(`bidP${i}`, toneClass(cur.bids[i]?.price || 0));
        } else if (cur.bids[i]?.vol !== prev.bids[i]?.vol) {
          mark(`bidV${i}`, 'animate-flash-vol');
        }

        if (cur.asks[i]?.price !== prev.asks[i]?.price) {
          mark(`askP${i}`, toneClass(cur.asks[i]?.price || 0));
        } else if (cur.asks[i]?.vol !== prev.asks[i]?.vol) {
          mark(`askV${i}`, 'animate-flash-vol');
        }
      }
    }

    // Update snapshot ref
    const nextPrev: Record<string, StockQuote> = { ...prevMap };
    for (const sym of displaySymbols) {
      if (stocks[sym]) nextPrev[sym] = stocks[sym];
    }
    prevStocksRef.current = nextPrev;

    if (hasChanges) {
      setFlashes((old) => ({ ...old, ...nextFlashes }));
    }
  }, [stocks, displaySymbols]);

  const handlePickSearch = (symbol: string) => {
    const sym = symbol.toUpperCase();
    onAddWatchSymbol(sym);
    setCustomWatchlist((prev) => (prev.includes(sym) ? prev : [sym, ...prev]));
    onSelectSymbol(sym);
    setSearchQuery('');
    setShowDropdown(false);
  };

  const getFlash = (sym: string, field: string) => {
    const f = flashes[`${sym}_${field}`];
    return f ? { className: f.cls, key: `${field}_${f.seq}` } : { className: '', key: field };
  };

  const groupKeys = Object.keys(groups);

  return (
    <section className="flex flex-col bg-[#111622] border border-[#232e42] rounded-md overflow-hidden h-full">
      {/* Watchlist Tabs + Search Bar */}
      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-[#151b28] border-b border-[#232e42] shrink-0 flex-wrap">
        <div className="flex items-center gap-1 overflow-x-auto">
          {groupKeys.map((g) => (
            <button
              key={g}
              onClick={() => setActiveGroup(g)}
              className={`px-2 py-1 rounded text-[11px] font-semibold whitespace-nowrap transition-colors ${
                activeGroup === g
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-[#1d273b]'
              }`}
            >
              {g}
            </button>
          ))}
          <button
            onClick={() => setActiveGroup('DANH_MUC')}
            className={`px-2 py-1 rounded text-[11px] font-semibold whitespace-nowrap flex items-center gap-1 transition-colors ${
              activeGroup === 'DANH_MUC'
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                : 'text-slate-400 hover:text-slate-200 hover:bg-[#1d273b]'
            }`}
          >
            <Star className="w-3 h-3" />
            <span>Đang giữ ({holdingSymbols.length})</span>
          </button>
        </div>

        {/* Stock Search + Unit Hint */}
        <div className="flex items-center gap-3">
          <span className="hidden 2xl:inline text-[10px] text-slate-400">
            Đơn vị giá: <b className="text-slate-300">1,000đ</b> | KL: <b className="text-slate-300">CP</b> • Click bước giá để điền lệnh nhanh
          </span>

          <div className="relative">
            <div className="flex items-center bg-[#0b0e14] border border-[#2a364d] focus-within:border-emerald-500 rounded px-2 py-1 w-48 sm:w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 mr-1.5 shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onFocus={() => setShowDropdown(true)}
                onBlur={() => setTimeout(() => setShowDropdown(false), 180)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setShowDropdown(true);
                }}
                placeholder="Tìm mã HOSE (VD: VCB, DIG...)"
                className="bg-transparent text-xs text-white placeholder-slate-500 focus:outline-none w-full uppercase"
              />
              {searchQuery && (
                <button onClick={() => setSearchQuery('')} className="text-slate-400 hover:text-white">
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {showDropdown && searchResults.length > 0 && (
              <div className="absolute right-0 mt-1 w-72 max-h-64 overflow-y-auto bg-[#151b28] border border-[#2f3d57] rounded-md shadow-2xl z-40 divide-y divide-[#1f293c]">
                {searchResults.map((item) => (
                  <button
                    key={item.symbol}
                    onMouseDown={() => handlePickSearch(item.symbol)}
                    className="w-full px-2.5 py-1.5 flex items-center justify-between text-left hover:bg-[#1f2a40] transition-colors"
                  >
                    <div className="min-w-0 pr-2">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-bold text-xs text-white">{item.symbol}</span>
                        <span className="text-[9px] px-1 rounded bg-slate-700 text-slate-300">{item.exchange}</span>
                      </div>
                      <div className="text-[10px] text-slate-400 truncate">{item.companyName}</div>
                    </div>
                    <div className="text-right shrink-0 flex items-center gap-2">
                      <div>
                        <div className="text-xs font-mono font-semibold text-slate-200">
                          {formatPriceBoard(item.matchPrice || item.refPrice)}
                        </div>
                        <div
                          className={`text-[10px] font-mono ${
                            item.priceChangePercent > 0
                              ? 'text-[#22c55e]'
                              : item.priceChangePercent < 0
                              ? 'text-[#ef4444]'
                              : 'text-[#facc15]'
                          }`}
                        >
                          {formatPercent(item.priceChangePercent)}
                        </div>
                      </div>
                      <Plus className="w-3.5 h-3.5 text-emerald-400" />
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* High-Density SSI iBoard Table */}
      <div className="overflow-auto flex-1">
        <table className="w-full border-collapse text-[11px] font-mono tabular-nums">
          <thead className="sticky top-0 z-20 bg-[#1a2233] text-slate-300 select-none">
            <tr className="border-b border-[#273349]">
              <th rowSpan={2} className="px-2 py-1 text-left border-r border-[#232e42] font-sans font-semibold sticky left-0 bg-[#1a2233] z-30 min-w-[60px]">
                Mã CK
              </th>
              <th rowSpan={2} className="px-1.5 py-1 text-right border-r border-[#232e42] text-[#d946ef] font-sans font-semibold">
                Trần
              </th>
              <th rowSpan={2} className="px-1.5 py-1 text-right border-r border-[#232e42] text-[#06b6d4] font-sans font-semibold">
                Sàn
              </th>
              <th rowSpan={2} className="px-1.5 py-1 text-right border-r border-[#2b374e] text-[#facc15] font-sans font-semibold">
                TC
              </th>
              <th colSpan={6} className="px-1 py-0.5 text-center border-r border-[#2b374e] font-sans font-semibold text-emerald-300/90 bg-[#162030]">
                Bên Mua
              </th>
              <th colSpan={4} className="px-1 py-0.5 text-center border-r border-[#2b374e] font-sans font-semibold text-white bg-[#1e2940]">
                Khớp lệnh
              </th>
              <th colSpan={6} className="px-1 py-0.5 text-center border-r border-[#2b374e] font-sans font-semibold text-rose-300/90 bg-[#162030]">
                Bên Bán
              </th>
              <th rowSpan={2} className="px-1.5 py-1 text-right border-r border-[#232e42] font-sans font-semibold">
                Tổng KL
              </th>
              <th rowSpan={2} className="px-1.5 py-1 text-right border-r border-[#232e42] font-sans font-semibold">
                Cao
              </th>
              <th rowSpan={2} className="px-1.5 py-1 text-right font-sans font-semibold">
                Thấp
              </th>
            </tr>
            <tr className="border-b border-[#2b374e] text-[10px] text-slate-400 font-sans">
              {/* Bên Mua: Giá 3, KL 3, Giá 2, KL 2, Giá 1, KL 1 */}
              <th className="px-1.5 py-0.5 text-right border-r border-[#1f293c]">Giá 3</th>
              <th className="px-1.5 py-0.5 text-right border-r border-[#1f293c]">KL 3</th>
              <th className="px-1.5 py-0.5 text-right border-r border-[#1f293c]">Giá 2</th>
              <th className="px-1.5 py-0.5 text-right border-r border-[#1f293c]">KL 2</th>
              <th className="px-1.5 py-0.5 text-right border-r border-[#1f293c]">Giá 1</th>
              <th className="px-1.5 py-0.5 text-right border-r border-[#2b374e]">KL 1</th>
              {/* Khớp lệnh */}
              <th className="px-1.5 py-0.5 text-right border-r border-[#1f293c] bg-[#1b253a]">Giá</th>
              <th className="px-1.5 py-0.5 text-right border-r border-[#1f293c] bg-[#1b253a]">KL</th>
              <th className="px-1.5 py-0.5 text-right border-r border-[#1f293c] bg-[#1b253a]">+/-</th>
              <th className="px-1.5 py-0.5 text-right border-r border-[#2b374e] bg-[#1b253a]">%</th>
              {/* Bên Bán: Giá 1, KL 1, Giá 2, KL 2, Giá 3, KL 3 */}
              <th className="px-1.5 py-0.5 text-right border-r border-[#1f293c]">Giá 1</th>
              <th className="px-1.5 py-0.5 text-right border-r border-[#1f293c]">KL 1</th>
              <th className="px-1.5 py-0.5 text-right border-r border-[#1f293c]">Giá 2</th>
              <th className="px-1.5 py-0.5 text-right border-r border-[#1f293c]">KL 2</th>
              <th className="px-1.5 py-0.5 text-right border-r border-[#1f293c]">Giá 3</th>
              <th className="px-1.5 py-0.5 text-right border-r border-[#2b374e]">KL 3</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-[#1b2333]">
            {displaySymbols.length === 0 ? (
              <tr>
                <td colSpan={23} className="py-8 text-center text-slate-500 font-sans text-xs">
                  {activeGroup === 'DANH_MUC'
                    ? 'Bạn chưa nắm giữ cổ phiếu nào. Hãy chọn mã trên bảng điện để đặt lệnh Mua!'
                    : 'Đang tải dữ liệu bảng giá HOSE...'}
                </td>
              </tr>
            ) : (
              displaySymbols.map((sym, rowIdx) => {
                const s = stocks[sym];
                if (!s) return null;
                const isSelected = sym === selectedSymbol;
                const matchColor = getPriceColorClass(s.matchPrice, s.refPrice, s.ceiling, s.floor);
                const highColor = getPriceColorClass(s.high, s.refPrice, s.ceiling, s.floor);
                const lowColor = getPriceColorClass(s.low, s.refPrice, s.ceiling, s.floor);

                const bid3 = s.bids[2] || { price: 0, vol: 0 };
                const bid2 = s.bids[1] || { price: 0, vol: 0 };
                const bid1 = s.bids[0] || { price: 0, vol: 0 };
                const ask1 = s.asks[0] || { price: 0, vol: 0 };
                const ask2 = s.asks[1] || { price: 0, vol: 0 };
                const ask3 = s.asks[2] || { price: 0, vol: 0 };

                const rowBg = isSelected
                  ? 'bg-[#1f2d47]'
                  : rowIdx % 2 === 0
                  ? 'bg-[#101520]'
                  : 'bg-[#131926]';

                const matchFlash = getFlash(sym, 'match');
                const matchVolFlash = getFlash(sym, 'matchVol');
                const totalVolFlash = getFlash(sym, 'totalVol');

                return (
                  <tr
                    key={sym}
                    onClick={() => onSelectSymbol(sym)}
                    className={`${rowBg} hover:bg-[#1d273b] cursor-pointer transition-colors`}
                  >
                    {/* Mã CK */}
                    <td
                      title={s.companyName}
                      className={`px-2 py-1 font-bold border-r border-[#232e42] sticky left-0 z-10 ${
                        isSelected ? 'bg-[#1f2d47] border-l-2 border-l-emerald-400' : rowIdx % 2 === 0 ? 'bg-[#101520]' : 'bg-[#131926]'
                      } ${matchColor}`}
                    >
                      {s.symbol}
                    </td>

                    {/* Trần / Sàn / TC */}
                    <td
                      onClick={(e) => {
                        e.stopPropagation();
                        onClickPrice(sym, s.ceiling);
                      }}
                      className="px-1.5 py-1 text-right border-r border-[#1f293c] text-[#d946ef] hover:underline"
                    >
                      {formatPriceBoard(s.ceiling)}
                    </td>
                    <td
                      onClick={(e) => {
                        e.stopPropagation();
                        onClickPrice(sym, s.floor);
                      }}
                      className="px-1.5 py-1 text-right border-r border-[#1f293c] text-[#06b6d4] hover:underline"
                    >
                      {formatPriceBoard(s.floor)}
                    </td>
                    <td
                      onClick={(e) => {
                        e.stopPropagation();
                        onClickPrice(sym, s.refPrice);
                      }}
                      className="px-1.5 py-1 text-right border-r border-[#2b374e] text-[#facc15] hover:underline"
                    >
                      {formatPriceBoard(s.refPrice)}
                    </td>

                    {/* Bên Mua: 3 -> 2 -> 1 */}
                    {[
                      { lvl: bid3, idx: 2 },
                      { lvl: bid2, idx: 1 },
                      { lvl: bid1, idx: 0 },
                    ].map(({ lvl, idx }) => {
                      const pColor = getPriceColorClass(lvl.price, s.refPrice, s.ceiling, s.floor);
                      const fP = getFlash(sym, `bidP${idx}`);
                      const fV = getFlash(sym, `bidV${idx}`);
                      return (
                        <React.Fragment key={`b${idx}`}>
                          <td
                            key={fP.key}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (lvl.price > 0) onClickPrice(sym, lvl.price, 'SELL');
                            }}
                            title={lvl.price > 0 ? 'Click để đặt giá này (Bán nhanh khớp bên Mua)' : ''}
                            className={`px-1.5 py-1 text-right border-r border-[#1b2333] hover:bg-white/10 ${pColor} ${fP.className}`}
                          >
                            {formatPriceBoard(lvl.price)}
                          </td>
                          <td
                            key={fV.key}
                            className={`px-1.5 py-1 text-right text-slate-300 ${
                              idx === 0 ? 'border-r border-[#2b374e]' : 'border-r border-[#1b2333]'
                            } ${fV.className}`}
                          >
                            {formatVolBoard(lvl.vol)}
                          </td>
                        </React.Fragment>
                      );
                    })}

                    {/* Khớp lệnh */}
                    <td
                      key={matchFlash.key}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (s.matchPrice > 0) onClickPrice(sym, s.matchPrice);
                      }}
                      className={`px-1.5 py-1 text-right font-bold border-r border-[#1f293c] bg-[#161f31]/75 hover:bg-white/10 ${matchColor} ${matchFlash.className}`}
                    >
                      {formatPriceBoard(s.matchPrice)}
                    </td>
                    <td
                      key={matchVolFlash.key}
                      className={`px-1.5 py-1 text-right border-r border-[#1f293c] bg-[#161f31]/75 text-slate-200 ${matchVolFlash.className}`}
                    >
                      {formatVolBoard(s.matchVol)}
                    </td>
                    <td className={`px-1.5 py-1 text-right border-r border-[#1f293c] bg-[#161f31]/75 ${matchColor}`}>
                      {formatChangeBoard(s.priceChange)}
                    </td>
                    <td className={`px-1.5 py-1 text-right border-r border-[#2b374e] bg-[#161f31]/75 ${matchColor}`}>
                      {formatPercent(s.priceChangePercent)}
                    </td>

                    {/* Bên Bán: 1 -> 2 -> 3 */}
                    {[
                      { lvl: ask1, idx: 0 },
                      { lvl: ask2, idx: 1 },
                      { lvl: ask3, idx: 2 },
                    ].map(({ lvl, idx }) => {
                      const pColor = getPriceColorClass(lvl.price, s.refPrice, s.ceiling, s.floor);
                      const fP = getFlash(sym, `askP${idx}`);
                      const fV = getFlash(sym, `askV${idx}`);
                      return (
                        <React.Fragment key={`a${idx}`}>
                          <td
                            key={fP.key}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (lvl.price > 0) onClickPrice(sym, lvl.price, 'BUY');
                            }}
                            title={lvl.price > 0 ? 'Click để đặt giá này (Mua nhanh khớp bên Bán)' : ''}
                            className={`px-1.5 py-1 text-right border-r border-[#1b2333] hover:bg-white/10 ${pColor} ${fP.className}`}
                          >
                            {formatPriceBoard(lvl.price)}
                          </td>
                          <td
                            key={fV.key}
                            className={`px-1.5 py-1 text-right text-slate-300 ${
                              idx === 2 ? 'border-r border-[#2b374e]' : 'border-r border-[#1b2333]'
                            } ${fV.className}`}
                          >
                            {formatVolBoard(lvl.vol)}
                          </td>
                        </React.Fragment>
                      );
                    })}

                    {/* Tổng KL / Cao / Thấp */}
                    <td
                      key={totalVolFlash.key}
                      className={`px-1.5 py-1 text-right border-r border-[#1f293c] text-slate-200 ${totalVolFlash.className}`}
                    >
                      {formatVolBoard(s.totalVol)}
                    </td>
                    <td className={`px-1.5 py-1 text-right border-r border-[#1f293c] ${highColor}`}>
                      {formatPriceBoard(s.high)}
                    </td>
                    <td className={`px-1.5 py-1 text-right ${lowColor}`}>
                      {formatPriceBoard(s.low)}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};
