import React, { useEffect, useRef, useState } from 'react';
import {
  ColorType,
  CrosshairMode,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type Time,
} from 'lightweight-charts';
import { Loader2, TrendingUp } from 'lucide-react';
import type { CandleBar, StockQuote, Timeframe } from '../types/market';
import { marketDataService } from '../services/marketDataService';
import { calcMACD, calcRSI, calcSMA } from '../utils/indicators';
import {
  formatChangeBoard,
  formatPercent,
  formatPriceBoard,
  getPriceColorClass,
} from '../utils/hose';

interface TechnicalChartProps {
  symbol: string;
  quote?: StockQuote;
}

const TIMEFRAMES: Timeframe[] = ['1m', '5m', '15m', '1H', '1D'];

const STEP_SEC: Record<Timeframe, number> = {
  '1m': 60,
  '5m': 300,
  '15m': 900,
  '1H': 3600,
  '1D': 86400,
};

export const TechnicalChart: React.FC<TechnicalChartProps> = ({ symbol, quote }) => {
  const [timeframe, setTimeframe] = useState<Timeframe>('15m');
  const [showMA20, setShowMA20] = useState(true);
  const [showMA50, setShowMA50] = useState(true);
  const [showRSI, setShowRSI] = useState(false);
  const [showMACD, setShowMACD] = useState(false);

  const [candles, setCandles] = useState<CandleBar[]>([]);
  const [loading, setLoading] = useState(true);
  const [candleSource, setCandleSource] = useState<string>('');

  const mainContainerRef = useRef<HTMLDivElement>(null);
  const rsiContainerRef = useRef<HTMLDivElement>(null);
  const macdContainerRef = useRef<HTMLDivElement>(null);

  const mainChartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const ma20SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const ma50SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);

  const rsiChartRef = useRef<IChartApi | null>(null);
  const rsiSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);

  const macdChartRef = useRef<IChartApi | null>(null);
  const macdLineRef = useRef<ISeriesApi<'Line'> | null>(null);
  const macdSignalRef = useRef<ISeriesApi<'Line'> | null>(null);
  const macdHistRef = useRef<ISeriesApi<'Histogram'> | null>(null);

  // Fetch OHLCV candles when symbol or timeframe changes
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const hint = quote?.matchPrice || quote?.refPrice || 30000;

    marketDataService.fetchCandles(symbol, timeframe, hint).then(({ candles: bars, source }) => {
      if (cancelled) return;
      setCandles(bars);
      setCandleSource(source);
      setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [symbol, timeframe]);

  // Real-time update of the latest candle when live/sim tick arrives
  useEffect(() => {
    if (!quote || !quote.matchPrice || candles.length === 0) return;
    const step = STEP_SEC[timeframe];
    const nowBucket = Math.floor(Date.now() / 1000 / step) * step;

    setCandles((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      const price = quote.matchPrice;
      const addVol = quote.matchVol || 100;

      if (nowBucket > last.time && nowBucket - last.time <= step * 3) {
        const nextBar: CandleBar = {
          time: nowBucket,
          open: last.close,
          high: Math.max(last.close, price),
          low: Math.min(last.close, price),
          close: price,
          volume: addVol,
        };
        return [...prev, nextBar];
      }

      if (last.close === price) return prev;
      const updatedLast: CandleBar = {
        ...last,
        high: Math.max(last.high, price),
        low: Math.min(last.low, price),
        close: price,
        volume: last.volume + addVol,
      };
      return [...prev.slice(0, -1), updatedLast];
    });
  }, [quote?.matchPrice, quote?.updatedAt, timeframe]);

  // Initialize main TradingView Lightweight Chart
  useEffect(() => {
    if (!mainContainerRef.current) return;
    const el = mainContainerRef.current;

    const chart = createChart(el, {
      layout: {
        background: { type: ColorType.Solid, color: '#0e131d' },
        textColor: '#94a3b8',
        fontFamily: 'JetBrains Mono, monospace',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: '#1a2333' },
        horzLines: { color: '#1a2333' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: '#475569', labelBackgroundColor: '#1e293b' },
        horzLine: { color: '#475569', labelBackgroundColor: '#1e293b' },
      },
      rightPriceScale: {
        borderColor: '#232e42',
        scaleMargins: { top: 0.08, bottom: 0.22 },
      },
      timeScale: {
        borderColor: '#232e42',
        timeVisible: true,
        secondsVisible: false,
      },
      width: el.clientWidth,
      height: el.clientHeight,
    });

    const candleSeries = chart.addCandlestickSeries({
      upColor: '#22c55e',
      downColor: '#ef4444',
      borderUpColor: '#22c55e',
      borderDownColor: '#ef4444',
      wickUpColor: '#22c55e',
      wickDownColor: '#ef4444',
    });

    const volSeries = chart.addHistogramSeries({
      priceFormat: { type: 'volume' },
      priceScaleId: 'vol',
    });
    chart.priceScale('vol').applyOptions({
      scaleMargins: { top: 0.8, bottom: 0 },
    });

    const ma20Series = chart.addLineSeries({
      color: '#38bdf8',
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    });

    const ma50Series = chart.addLineSeries({
      color: '#f59e0b',
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    });

    mainChartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    volSeriesRef.current = volSeries;
    ma20SeriesRef.current = ma20Series;
    ma50SeriesRef.current = ma50Series;

    const ro = new ResizeObserver(() => {
      if (el.clientWidth > 0 && el.clientHeight > 0) {
        chart.applyOptions({ width: el.clientWidth, height: el.clientHeight });
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.remove();
      mainChartRef.current = null;
    };
  }, []);

  // Initialize / teardown RSI sub-chart
  useEffect(() => {
    if (!showRSI || !rsiContainerRef.current) {
      rsiChartRef.current = null;
      rsiSeriesRef.current = null;
      return;
    }
    const el = rsiContainerRef.current;
    const chart = createChart(el, {
      layout: {
        background: { type: ColorType.Solid, color: '#0c111a' },
        textColor: '#94a3b8',
        fontFamily: 'JetBrains Mono, monospace',
        fontSize: 10,
      },
      grid: {
        vertLines: { color: '#182030' },
        horzLines: { color: '#182030' },
      },
      rightPriceScale: { borderColor: '#232e42' },
      timeScale: { borderColor: '#232e42', visible: false },
      width: el.clientWidth,
      height: el.clientHeight,
    });

    const rsiSeries = chart.addLineSeries({
      color: '#c084fc',
      lineWidth: 2,
      priceLineVisible: false,
    });
    rsiSeries.createPriceLine({ price: 70, color: '#ef444480', lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: '' });
    rsiSeries.createPriceLine({ price: 30, color: '#22c55e80', lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: '' });

    rsiChartRef.current = chart;
    rsiSeriesRef.current = rsiSeries;

    const ro = new ResizeObserver(() => {
      if (el.clientWidth > 0 && el.clientHeight > 0) {
        chart.applyOptions({ width: el.clientWidth, height: el.clientHeight });
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.remove();
      rsiChartRef.current = null;
    };
  }, [showRSI]);

  // Initialize / teardown MACD sub-chart
  useEffect(() => {
    if (!showMACD || !macdContainerRef.current) {
      macdChartRef.current = null;
      macdLineRef.current = null;
      macdSignalRef.current = null;
      macdHistRef.current = null;
      return;
    }
    const el = macdContainerRef.current;
    const chart = createChart(el, {
      layout: {
        background: { type: ColorType.Solid, color: '#0c111a' },
        textColor: '#94a3b8',
        fontFamily: 'JetBrains Mono, monospace',
        fontSize: 10,
      },
      grid: {
        vertLines: { color: '#182030' },
        horzLines: { color: '#182030' },
      },
      rightPriceScale: { borderColor: '#232e42' },
      timeScale: { borderColor: '#232e42', visible: false },
      width: el.clientWidth,
      height: el.clientHeight,
    });

    const hist = chart.addHistogramSeries({ priceLineVisible: false });
    const macdLine = chart.addLineSeries({ color: '#38bdf8', lineWidth: 1, priceLineVisible: false });
    const signalLine = chart.addLineSeries({ color: '#f97316', lineWidth: 1, priceLineVisible: false });

    macdChartRef.current = chart;
    macdHistRef.current = hist;
    macdLineRef.current = macdLine;
    macdSignalRef.current = signalLine;

    const ro = new ResizeObserver(() => {
      if (el.clientWidth > 0 && el.clientHeight > 0) {
        chart.applyOptions({ width: el.clientWidth, height: el.clientHeight });
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.remove();
      macdChartRef.current = null;
    };
  }, [showMACD]);

  // Push candle + indicator data to charts
  useEffect(() => {
    if (candles.length === 0) return;

    if (candleSeriesRef.current && volSeriesRef.current) {
      candleSeriesRef.current.setData(
        candles.map((c) => ({
          time: c.time as Time,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        }))
      );

      volSeriesRef.current.setData(
        candles.map((c) => ({
          time: c.time as Time,
          value: c.volume,
          color: c.close >= c.open ? 'rgba(34, 197, 94, 0.35)' : 'rgba(239, 68, 68, 0.35)',
        }))
      );
    }

    if (ma20SeriesRef.current) {
      ma20SeriesRef.current.setData(
        showMA20 ? calcSMA(candles, 20).map((p) => ({ time: p.time as Time, value: p.value })) : []
      );
    }

    if (ma50SeriesRef.current) {
      ma50SeriesRef.current.setData(
        showMA50 ? calcSMA(candles, 50).map((p) => ({ time: p.time as Time, value: p.value })) : []
      );
    }

    if (showRSI && rsiSeriesRef.current) {
      const rsiData = calcRSI(candles, 14);
      rsiSeriesRef.current.setData(rsiData.map((p) => ({ time: p.time as Time, value: p.value })));
      rsiChartRef.current?.timeScale().fitContent();
    }

    if (showMACD && macdLineRef.current && macdSignalRef.current && macdHistRef.current) {
      const macdData = calcMACD(candles, 12, 26, 9);
      macdLineRef.current.setData(macdData.map((p) => ({ time: p.time as Time, value: p.macd })));
      macdSignalRef.current.setData(macdData.map((p) => ({ time: p.time as Time, value: p.signal })));
      macdHistRef.current.setData(
        macdData.map((p) => ({
          time: p.time as Time,
          value: p.histogram,
          color: p.histogram >= 0 ? 'rgba(34, 197, 94, 0.55)' : 'rgba(239, 68, 68, 0.55)',
        }))
      );
      macdChartRef.current?.timeScale().fitContent();
    }
  }, [candles, showMA20, showMA50, showRSI, showMACD]);

  // Fit content when changing symbol/timeframe
  useEffect(() => {
    if (!loading && candles.length > 0) {
      mainChartRef.current?.timeScale().fitContent();
    }
  }, [loading, symbol, timeframe]);

  const priceColor = quote
    ? getPriceColorClass(quote.matchPrice, quote.refPrice, quote.ceiling, quote.floor)
    : 'text-slate-200';

  return (
    <div className="flex flex-col bg-[#111622] border border-[#232e42] rounded-md overflow-hidden h-full">
      {/* Chart Toolbar */}
      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-[#151b28] border-b border-[#232e42] flex-wrap shrink-0">
        {/* Selected Stock Summary */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="font-mono font-bold text-sm text-white">{symbol}</span>
            <span className="text-[10px] px-1 py-0.5 rounded bg-slate-800 text-slate-400 font-semibold">HOSE</span>
          </div>

          {quote && (
            <div className="flex items-center gap-2 font-mono text-xs tabular-nums">
              <span className={`font-bold ${priceColor}`}>{formatPriceBoard(quote.matchPrice)}</span>
              <span className={`text-[11px] ${priceColor}`}>
                {formatChangeBoard(quote.priceChange)} ({formatPercent(quote.priceChangePercent)})
              </span>
              <span className="hidden md:inline text-[10px] text-slate-500">|</span>
              <span className="hidden md:inline text-[10px]">
                <span className="text-slate-400">Trần:</span>{' '}
                <span className="text-[#d946ef] font-semibold">{formatPriceBoard(quote.ceiling)}</span>
              </span>
              <span className="hidden md:inline text-[10px]">
                <span className="text-slate-400">Sàn:</span>{' '}
                <span className="text-[#06b6d4] font-semibold">{formatPriceBoard(quote.floor)}</span>
              </span>
              <span className="hidden md:inline text-[10px]">
                <span className="text-slate-400">TC:</span>{' '}
                <span className="text-[#facc15] font-semibold">{formatPriceBoard(quote.refPrice)}</span>
              </span>
            </div>
          )}
        </div>

        {/* Timeframe & Indicator Toggles */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center bg-[#0b0e14] rounded p-0.5 border border-[#232e42]">
            {TIMEFRAMES.map((tf) => (
              <button
                key={tf}
                onClick={() => setTimeframe(tf)}
                className={`px-2 py-0.5 text-[11px] font-mono rounded transition-colors ${
                  timeframe === tf
                    ? 'bg-emerald-500/25 text-emerald-300 font-bold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1">
            <button
              onClick={() => setShowMA20((v) => !v)}
              className={`px-1.5 py-0.5 text-[10px] font-mono rounded border transition-colors ${
                showMA20
                  ? 'bg-sky-500/20 border-sky-500/50 text-sky-300'
                  : 'bg-[#0b0e14] border-[#232e42] text-slate-500 hover:text-slate-300'
              }`}
            >
              MA20
            </button>
            <button
              onClick={() => setShowMA50((v) => !v)}
              className={`px-1.5 py-0.5 text-[10px] font-mono rounded border transition-colors ${
                showMA50
                  ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                  : 'bg-[#0b0e14] border-[#232e42] text-slate-500 hover:text-slate-300'
              }`}
            >
              MA50
            </button>
            <button
              onClick={() => setShowRSI((v) => !v)}
              className={`px-1.5 py-0.5 text-[10px] font-mono rounded border transition-colors ${
                showRSI
                  ? 'bg-purple-500/20 border-purple-500/50 text-purple-300'
                  : 'bg-[#0b0e14] border-[#232e42] text-slate-500 hover:text-slate-300'
              }`}
            >
              RSI(14)
            </button>
            <button
              onClick={() => setShowMACD((v) => !v)}
              className={`px-1.5 py-0.5 text-[10px] font-mono rounded border transition-colors ${
                showMACD
                  ? 'bg-orange-500/20 border-orange-500/50 text-orange-300'
                  : 'bg-[#0b0e14] border-[#232e42] text-slate-500 hover:text-slate-300'
              }`}
            >
              MACD
            </button>
          </div>
        </div>
      </div>

      {/* Chart Canvas Area */}
      <div className="flex-1 flex flex-col min-h-0 relative bg-[#0e131d]">
        {loading && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#0e131d]/75">
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
              <span>Đang tải biểu đồ {symbol} ({timeframe})...</span>
            </div>
          </div>
        )}

        {/* Watermark / Source tag */}
        <div className="absolute top-1.5 left-2.5 z-[5] pointer-events-none flex items-center gap-2 text-[10px] text-slate-500">
          <span>{quote?.companyName}</span>
          {candleSource && (
            <span className="px-1 py-0.2 rounded bg-white/5 text-[9px]">
              {candleSource === 'SSI_LIVE' ? 'Dữ liệu SSI' : 'Mô phỏng'}
            </span>
          )}
        </div>

        <div ref={mainContainerRef} className="flex-1 min-h-[160px] w-full" />

        {showRSI && (
          <div className="h-[92px] border-t border-[#232e42] relative shrink-0">
            <span className="absolute top-1 left-2 z-[5] text-[10px] font-mono text-purple-300 pointer-events-none">
              RSI (14) — Quá mua: 70 | Quá bán: 30
            </span>
            <div ref={rsiContainerRef} className="w-full h-full" />
          </div>
        )}

        {showMACD && (
          <div className="h-[92px] border-t border-[#232e42] relative shrink-0">
            <span className="absolute top-1 left-2 z-[5] text-[10px] font-mono text-sky-300 pointer-events-none">
              MACD (12, 26, 9)
            </span>
            <div ref={macdContainerRef} className="w-full h-full" />
          </div>
        )}
      </div>
    </div>
  );
};
