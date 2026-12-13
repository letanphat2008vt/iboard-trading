import { stepPrice } from './hoseRules.js';

/**
 * After-Hours & Fallback Market Simulator
 * Anchors to the latest real closing prices fetched from SSI, and produces realistic
 * HOSE order-book ticks conforming strictly to +/-7% ceiling/floor & 10/50/100 VND tick steps.
 */
export class MarketSimulator {
  constructor() {
    this.stocks = new Map();
    this.indices = {};
    this.marketSentiment = 0; // Drifting market-wide beta factor
  }

  anchorFromReal(realStockMap, realIndices) {
    this.stocks.clear();
    for (const [sym, s] of realStockMap.entries()) {
      this.stocks.set(sym, {
        ...s,
        bids: s.bids.map((b) => ({ ...b })),
        asks: s.asks.map((a) => ({ ...a })),
        isSimulated: true,
      });
    }
    this.indices = {};
    for (const [k, v] of Object.entries(realIndices)) {
      this.indices[k] = { ...v, history: [...(v.history || [v.value])] };
    }
  }

  ensureStock(stock) {
    if (!this.stocks.has(stock.symbol)) {
      this.stocks.set(stock.symbol, {
        ...stock,
        bids: stock.bids.map((b) => ({ ...b })),
        asks: stock.asks.map((a) => ({ ...a })),
        isSimulated: true,
      });
    }
  }

  step(activeSymbols) {
    // Slowly evolve market-wide sentiment (mean-reverting)
    this.marketSentiment = this.marketSentiment * 0.92 + (Math.random() - 0.495) * 0.25;

    const changed = [];
    const now = Date.now();
    const targetList = activeSymbols && activeSymbols.length > 0 ? activeSymbols : Array.from(this.stocks.keys());

    let netPctMove = 0;
    let movedCount = 0;

    for (const sym of targetList) {
      const s = this.stocks.get(sym);
      if (!s || s.refPrice <= 0) continue;

      // Update ~45% of visible stocks on each tick for lively SSI iBoard realism
      if (Math.random() > 0.45) continue;

      const currentPrice = s.matchPrice > 0 ? s.matchPrice : s.refPrice;
      // Mean reversion pull toward refPrice so stocks don't immediately hit ceiling/floor
      const deviationFromRef = (currentPrice - s.refPrice) / s.refPrice;
      const pull = -deviationFromRef * 2.2;
      const shock = (Math.random() - 0.5) * 2.4 + this.marketSentiment * 0.45 + pull;

      let tickMove = 0;
      if (shock > 0.62) tickMove = 1;
      else if (shock > 1.35) tickMove = 2;
      else if (shock < -0.62) tickMove = -1;
      else if (shock < -1.35) tickMove = -2;

      let nextPrice = currentPrice;
      if (tickMove !== 0) {
        nextPrice = stepPrice(currentPrice, tickMove);
        if (nextPrice > s.ceiling) nextPrice = s.ceiling;
        if (nextPrice < s.floor) nextPrice = s.floor;
      }

      // Realistic HOSE match lot burst (multiples of 100)
      const baseLot = Math.max(1, Math.min(80, Math.round((s.totalVol || 1000000) / 180000)));
      const matchVol = (Math.floor(Math.random() * baseLot * 3) + 1) * 100;

      const priceChange = nextPrice - s.refPrice;
      const priceChangePercent = Number(((priceChange / s.refPrice) * 100).toFixed(2));

      // Rebuild realistic 3-level Bid/Ask around nextPrice
      const bids = [];
      const asks = [];
      const atCeiling = nextPrice >= s.ceiling;
      const atFloor = nextPrice <= s.floor;

      for (let i = 0; i < 3; i++) {
        // Bid side: if at ceiling, bid1 is ceiling; otherwise bid1 is nextPrice or 1 tick below
        const bidP = atCeiling ? stepPrice(nextPrice, -i) : stepPrice(nextPrice, -(i + (tickMove < 0 ? 1 : 0)));
        if (bidP >= s.floor && bidP <= s.ceiling && !(atFloor && i === 0 && Math.random() < 0.35)) {
          const prevVol = s.bids[i]?.vol || 50000;
          const nextVol = Math.max(100, Math.round((prevVol * (0.85 + Math.random() * 0.32)) / 100) * 100);
          bids.push({ price: bidP, vol: nextVol });
        } else {
          bids.push({ price: 0, vol: 0 });
        }

        // Ask side: if at floor, ask1 is floor; if at ceiling, occasionally empty ("trắng bên bán")
        const askP = atFloor ? stepPrice(nextPrice, i) : stepPrice(nextPrice, i + (tickMove >= 0 ? 1 : 0));
        if (askP <= s.ceiling && askP >= s.floor && !(atCeiling && i === 0 && Math.random() < 0.5)) {
          const prevVol = s.asks[i]?.vol || 50000;
          const nextVol = Math.max(100, Math.round((prevVol * (0.85 + Math.random() * 0.32)) / 100) * 100);
          asks.push({ price: askP, vol: nextVol });
        } else {
          asks.push({ price: 0, vol: 0 });
        }
      }

      // Ensure bid1 < ask1 whenever both exist
      if (bids[0].price > 0 && asks[0].price > 0 && bids[0].price >= asks[0].price) {
        const nudgedAsk = stepPrice(bids[0].price, 1);
        if (nudgedAsk <= s.ceiling) {
          asks[0].price = nudgedAsk;
          asks[1].price = stepPrice(nudgedAsk, 1) <= s.ceiling ? stepPrice(nudgedAsk, 1) : 0;
          asks[2].price = stepPrice(nudgedAsk, 2) <= s.ceiling ? stepPrice(nudgedAsk, 2) : 0;
        } else {
          asks[0] = { price: 0, vol: 0 };
        }
      }

      const updated = {
        ...s,
        matchPrice: nextPrice,
        matchVol,
        priceChange,
        priceChangePercent,
        totalVol: s.totalVol + matchVol,
        totalVal: s.totalVal + matchVol * nextPrice,
        high: Math.max(s.high || nextPrice, nextPrice),
        low: Math.min(s.low || nextPrice, nextPrice),
        bids,
        asks,
        updatedAt: now,
        isSimulated: true,
      };

      this.stocks.set(sym, updated);
      changed.push(updated);

      if (currentPrice > 0) {
        netPctMove += (nextPrice - currentPrice) / currentPrice;
        movedCount++;
      }
    }

    // Update simulated indices subtly in tandem with stock moves
    const avgMove = movedCount > 0 ? netPctMove / movedCount : 0;
    for (const idx of Object.values(this.indices)) {
      const beta = idx.id === 'VN30' ? 1.15 : idx.id === 'VNINDEX' ? 0.95 : 0.7;
      const noise = (Math.random() - 0.5) * 0.0005;
      const delta = idx.value * (avgMove * beta + noise);
      const nextVal = Number(Math.max(10, idx.value + delta).toFixed(2));
      const change = Number((nextVal - idx.prevValue).toFixed(2));
      const changePercent = idx.prevValue > 0 ? Number(((change / idx.prevValue) * 100).toFixed(2)) : 0;
      idx.value = nextVal;
      idx.change = change;
      idx.changePercent = changePercent;
      idx.totalValue += Math.round(Math.random() * 18000000000);
      idx.totalVolume += Math.round(Math.random() * 800000);
      idx.history = [...(idx.history || []).slice(-39), nextVal];
    }

    // Recompute VN30 advance/decline counts from simulated stocks
    if (this.indices.VN30) {
      let adv = 0, dec = 0, flat = 0, ceil = 0, flr = 0;
      for (const s of this.stocks.values()) {
        if (s.priceChange > 0) adv++;
        else if (s.priceChange < 0) dec++;
        else flat++;
        if (s.matchPrice >= s.ceiling) ceil++;
        if (s.matchPrice <= s.floor) flr++;
      }
      this.indices.VN30.advances = Math.min(30, adv);
      this.indices.VN30.declines = Math.min(30, dec);
      this.indices.VN30.nochanges = Math.max(0, 30 - this.indices.VN30.advances - this.indices.VN30.declines);
      this.indices.VN30.ceiling = ceil;
      this.indices.VN30.floor = flr;
    }

    return { changed, indices: this.indices };
  }

  generateFallbackCandles(symbol, timeframe = '15m') {
    const s = this.stocks.get(symbol);
    const anchor = s?.matchPrice || s?.refPrice || 30000;
    const stepSecMap = { '1m': 60, '5m': 300, '15m': 900, '1H': 3600, '1D': 86400 };
    const stepSec = stepSecMap[timeframe] || 900;
    const count = 120;
    const nowSec = Math.floor(Date.now() / 1000);
    const candles = [];

    let price = anchor * (0.94 + Math.random() * 0.08);
    for (let i = count; i >= 1; i--) {
      const time = Math.floor((nowSec - i * stepSec) / stepSec) * stepSec;
      const drift = (anchor - price) * 0.04;
      const open = Math.round(price / 50) * 50;
      const change = drift + (Math.random() - 0.5) * anchor * 0.015;
      const close = Math.max(1000, Math.round((open + change) / 50) * 50);
      const high = Math.max(open, close) + Math.round(Math.random() * anchor * 0.006 / 50) * 50;
      const low = Math.max(1000, Math.min(open, close) - Math.round(Math.random() * anchor * 0.006 / 50) * 50);
      const volume = (Math.floor(Math.random() * 900) + 100) * 100;
      candles.push({ time, open, high, low, close, volume });
      price = close;
    }
    if (candles.length > 0) {
      candles[candles.length - 1].close = anchor;
      candles[candles.length - 1].high = Math.max(candles[candles.length - 1].high, anchor);
      candles[candles.length - 1].low = Math.min(candles[candles.length - 1].low, anchor);
    }
    return candles;
  }
}
