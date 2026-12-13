import type { CandleBar } from '../types/market';

export interface LinePoint {
  time: number;
  value: number;
}

export interface MacdPoint {
  time: number;
  macd: number;
  signal: number;
  histogram: number;
}

export function calcSMA(candles: CandleBar[], period: number): LinePoint[] {
  if (candles.length < period) return [];
  const result: LinePoint[] = [];
  let sum = 0;
  for (let i = 0; i < candles.length; i++) {
    sum += candles[i].close;
    if (i >= period) {
      sum -= candles[i - period].close;
    }
    if (i >= period - 1) {
      result.push({
        time: candles[i].time,
        value: Number((sum / period).toFixed(2)),
      });
    }
  }
  return result;
}

export function calcEMA(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  if (values.length < period) return out;
  const k = 2 / (period + 1);
  let sum = 0;
  for (let i = 0; i < period; i++) sum += values[i];
  let ema = sum / period;
  out[period - 1] = ema;
  for (let i = period; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
    out[i] = ema;
  }
  return out;
}

export function calcRSI(candles: CandleBar[], period = 14): LinePoint[] {
  if (candles.length <= period) return [];
  const result: LinePoint[] = [];
  let gains = 0;
  let losses = 0;

  for (let i = 1; i <= period; i++) {
    const diff = candles[i].close - candles[i - 1].close;
    if (diff >= 0) gains += diff;
    else losses -= diff;
  }

  let avgGain = gains / period;
  let avgLoss = losses / period;

  const firstRsi = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  result.push({ time: candles[period].time, value: Number(firstRsi.toFixed(2)) });

  for (let i = period + 1; i < candles.length; i++) {
    const diff = candles[i].close - candles[i - 1].close;
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    const rsi = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
    result.push({ time: candles[i].time, value: Number(rsi.toFixed(2)) });
  }
  return result;
}

export function calcMACD(
  candles: CandleBar[],
  fastPeriod = 12,
  slowPeriod = 26,
  signalPeriod = 9
): MacdPoint[] {
  if (candles.length < slowPeriod + signalPeriod) return [];
  const closes = candles.map((c) => c.close);
  const fast = calcEMA(closes, fastPeriod);
  const slow = calcEMA(closes, slowPeriod);

  const macdLine: number[] = [];
  const macdIndices: number[] = [];
  for (let i = 0; i < candles.length; i++) {
    if (fast[i] !== null && slow[i] !== null) {
      macdLine.push((fast[i] as number) - (slow[i] as number));
      macdIndices.push(i);
    }
  }

  const signalLine = calcEMA(macdLine, signalPeriod);
  const points: MacdPoint[] = [];

  for (let j = 0; j < macdLine.length; j++) {
    if (signalLine[j] !== null) {
      const idx = macdIndices[j];
      const macd = Number(macdLine[j].toFixed(2));
      const signal = Number((signalLine[j] as number).toFixed(2));
      const histogram = Number((macd - signal).toFixed(2));
      points.push({ time: candles[idx].time, macd, signal, histogram });
    }
  }
  return points;
}
