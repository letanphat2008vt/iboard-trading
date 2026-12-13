import type {
  CandleBar,
  MarketIndex,
  MarketStatus,
  StockQuote,
  StockSearchResult,
  Timeframe,
} from '../types/market';
import {
  buildClientFallbackIndices,
  buildClientFallbackStocks,
  DEFAULT_SECTOR_GROUPS,
  generateSyntheticCandles,
  getLocalMarketStatus,
  stepClientFallbackTick,
} from '../data/fallbackStocks';

export interface MarketPacket {
  type: 'MARKET_SNAPSHOT' | 'MARKET_TICK';
  source: string;
  simulationMode: boolean;
  marketStatus: MarketStatus;
  indices: Record<string, MarketIndex>;
  stocks: StockQuote[];
  groups?: Record<string, string[]>;
  timestamp: number;
}

type PacketListener = (packet: MarketPacket) => void;
type ConnectionListener = (connected: boolean, source: string) => void;

const API_BASE = import.meta.env.VITE_API_BASE || '';

function resolveWsUrl(): string {
  if (import.meta.env.VITE_WS_URL) return import.meta.env.VITE_WS_URL;
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws/market`;
}

/**
 * Separated Market Data Service
 * - Connects via WebSocket to the backend Market Proxy (real SSI HOSE live order book + after-hours simulator).
 * - Automatically falls back to a local HOSE-compliant simulator if the backend is offline,
 *   and smoothly reconnects when the backend returns.
 */
class MarketDataService {
  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private fallbackTimer: number | null = null;
  private listeners = new Set<PacketListener>();
  private connListeners = new Set<ConnectionListener>();

  private isConnected = false;
  private currentSource = 'CONNECTING';
  private simulationMode = false;
  private subscribedSymbols = new Set<string>(DEFAULT_SECTOR_GROUPS.VN30);

  // Local fallback state (used only when backend WS is unreachable)
  private fallbackStocks: Record<string, StockQuote> = buildClientFallbackStocks();
  private fallbackIndices: Record<string, MarketIndex> = buildClientFallbackIndices();

  connect() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    try {
      const ws = new WebSocket(resolveWsUrl());
      this.ws = ws;

      ws.onopen = () => {
        this.isConnected = true;
        this.stopFallbackLoop();
        this.notifyConn(true, this.currentSource);
        // Sync preferences immediately
        this.sendRaw({ type: 'SUBSCRIBE', symbols: Array.from(this.subscribedSymbols) });
        if (this.simulationMode) {
          this.sendRaw({ type: 'SET_MODE', simulationMode: true });
        }
      };

      ws.onmessage = (event) => {
        try {
          const packet = JSON.parse(event.data) as MarketPacket;
          this.currentSource = packet.source;
          this.notifyConn(true, packet.source);
          this.emitPacket(packet);
        } catch {
          // ignore malformed packet
        }
      };

      ws.onerror = () => {
        // triggers onclose
      };

      ws.onclose = () => {
        this.isConnected = false;
        this.ws = null;
        this.currentSource = 'LOCAL_FALLBACK';
        this.notifyConn(false, 'LOCAL_FALLBACK');
        this.startFallbackLoop();
        this.scheduleReconnect();
      };
    } catch {
      this.startFallbackLoop();
      this.scheduleReconnect();
    }
  }

  disconnect() {
    if (this.reconnectTimer) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.stopFallbackLoop();
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  private scheduleReconnect() {
    if (this.reconnectTimer) return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, 4000);
  }

  private startFallbackLoop() {
    if (this.fallbackTimer) return;
    // Push immediate fallback snapshot
    this.emitPacket({
      type: 'MARKET_SNAPSHOT',
      source: 'LOCAL_FALLBACK',
      simulationMode: true,
      marketStatus: getLocalMarketStatus(),
      indices: this.fallbackIndices,
      stocks: Object.values(this.fallbackStocks),
      groups: DEFAULT_SECTOR_GROUPS,
      timestamp: Date.now(),
    });

    this.fallbackTimer = window.setInterval(() => {
      if (!this.simulationMode && !getLocalMarketStatus().isTradingHours) {
        // Still push clock status update when idle
        this.emitPacket({
          type: 'MARKET_TICK',
          source: 'LOCAL_FALLBACK',
          simulationMode: false,
          marketStatus: getLocalMarketStatus(),
          indices: this.fallbackIndices,
          stocks: [],
          timestamp: Date.now(),
        });
        return;
      }

      const { updatedStocks, updatedIndices } = stepClientFallbackTick(
        this.fallbackStocks,
        this.fallbackIndices
      );
      for (const s of updatedStocks) {
        this.fallbackStocks[s.symbol] = s;
      }
      this.fallbackIndices = updatedIndices;

      this.emitPacket({
        type: 'MARKET_TICK',
        source: 'LOCAL_FALLBACK',
        simulationMode: this.simulationMode,
        marketStatus: getLocalMarketStatus(),
        indices: this.fallbackIndices,
        stocks: updatedStocks,
        timestamp: Date.now(),
      });
    }, 1400);
  }

  private stopFallbackLoop() {
    if (this.fallbackTimer) {
      window.clearInterval(this.fallbackTimer);
      this.fallbackTimer = null;
    }
  }

  setSimulationMode(enabled: boolean) {
    this.simulationMode = enabled;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.sendRaw({ type: 'SET_MODE', simulationMode: enabled });
    }
  }

  subscribeSymbols(symbols: string[]) {
    let added = false;
    for (const s of symbols) {
      const upper = s.toUpperCase().trim();
      if (upper && !this.subscribedSymbols.has(upper)) {
        this.subscribedSymbols.add(upper);
        added = true;
      }
    }
    if (added && this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.sendRaw({ type: 'SUBSCRIBE', symbols: Array.from(this.subscribedSymbols) });
    }
  }

  async searchStocks(query: string): Promise<StockSearchResult[]> {
    const q = query.trim().toUpperCase();
    try {
      const res = await fetch(`${API_BASE}/api/market/search?q=${encodeURIComponent(q)}`);
      if (!res.ok) throw new Error('Search API error');
      const data = await res.json();
      return data.results || [];
    } catch {
      return Object.values(this.fallbackStocks)
        .filter((s) => !q || s.symbol.includes(q) || s.companyName.toUpperCase().includes(q))
        .slice(0, 20)
        .map((s) => ({
          symbol: s.symbol,
          companyName: s.companyName,
          exchange: s.exchange,
          matchPrice: s.matchPrice,
          refPrice: s.refPrice,
          priceChangePercent: s.priceChangePercent,
        }));
    }
  }

  async fetchCandles(symbol: string, timeframe: Timeframe, anchorPriceHint = 30000): Promise<{
    candles: CandleBar[];
    source: string;
  }> {
    try {
      const res = await fetch(
        `${API_BASE}/api/market/candles/${encodeURIComponent(symbol.toUpperCase())}?timeframe=${timeframe}`
      );
      if (!res.ok) throw new Error('Candle API error');
      const data = await res.json();
      if (Array.isArray(data.candles) && data.candles.length > 0) {
        return { candles: data.candles, source: data.source || 'SSI_LIVE' };
      }
      throw new Error('Empty candles');
    } catch {
      return {
        candles: generateSyntheticCandles(anchorPriceHint, timeframe),
        source: 'SIMULATED',
      };
    }
  }

  onPacket(listener: PacketListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  onConnectionChange(listener: ConnectionListener): () => void {
    this.connListeners.add(listener);
    listener(this.isConnected, this.currentSource);
    return () => this.connListeners.delete(listener);
  }

  private sendRaw(payload: unknown) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  private emitPacket(packet: MarketPacket) {
    for (const cb of this.listeners) cb(packet);
  }

  private notifyConn(connected: boolean, source: string) {
    for (const cb of this.connListeners) cb(connected, source);
  }
}

export const marketDataService = new MarketDataService();
