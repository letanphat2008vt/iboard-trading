import express from 'express';
import cors from 'cors';
import http from 'http';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { fileURLToPath } from 'url';
import { WebSocketServer } from 'ws';
import { getVietnamMarketStatus } from './hoseRules.js';
import { buildSeedStocks, buildSeedIndices, VN30_SYMBOLS, SECTOR_GROUPS } from './seedData.js';
import { fetchSSIVN30, fetchSSIAllHOSE, fetchSSIIndices, fetchSSICandles } from './marketProviders.js';
import { MarketSimulator } from './simulatorEngine.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 4000);
const HOST = process.env.HOST || '0.0.0.0';

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws/market' });

// Live state cache
let realStocks = buildSeedStocks();
let realIndices = buildSeedIndices();
let dataSource = 'SEED';
let lastRealSync = null;
let allHoseCache = [];
let lastAllHoseFetch = 0;

const simulator = new MarketSimulator();
simulator.anchorFromReal(realStocks, realIndices);

// Connected WebSocket clients with individual preferences
const clients = new Map(); // ws -> { simulationMode: boolean, symbols: Set<string> }

async function syncRealMarketData(fullHose = false) {
  try {
    const [vn30List, idxObj] = await Promise.all([
      fetchSSIVN30(),
      fetchSSIIndices(realIndices),
    ]);

    for (const s of vn30List) {
      realStocks.set(s.symbol, s);
      simulator.ensureStock(s);
    }
    realIndices = idxObj;
    dataSource = 'SSI_LIVE';
    lastRealSync = Date.now();

    // Refresh full HOSE directory every 20 seconds (or on startup) so any searched HOSE symbol has live data
    const now = Date.now();
    if (fullHose || now - lastAllHoseFetch > 20000) {
      try {
        const hoseList = await fetchSSIAllHOSE();
        allHoseCache = hoseList;
        for (const s of hoseList) {
          realStocks.set(s.symbol, s);
          simulator.ensureStock(s);
        }
        lastAllHoseFetch = now;
      } catch (err) {
        console.warn('[MarketProxy] Full HOSE fetch skipped:', err.message);
      }
    }

    // Re-anchor simulator on first successful live sync
    if (!simulator._anchoredLive) {
      simulator.anchorFromReal(realStocks, realIndices);
      simulator._anchoredLive = true;
      console.log(`[MarketProxy] Anchored real prices from SSI (${realStocks.size} HOSE stocks).`);
    }
  } catch (err) {
    console.warn('[MarketProxy] SSI live fetch failed, using cached/seed data:', err.message);
    if (dataSource !== 'SSI_LIVE') {
      dataSource = 'OFFLINE_FALLBACK';
    }
  }
}

// Poll real SSI API every 2.2 seconds (during trading hours) or 12 seconds (after hours)
let pollTimer = null;
let isFirstSync = true;
async function scheduleLivePoll() {
  const status = getVietnamMarketStatus();
  await syncRealMarketData(isFirstSync);
  isFirstSync = false;

  // Push live updates to clients NOT in simulationMode
  for (const [ws, state] of clients.entries()) {
    if (ws.readyState !== 1 || state.simulationMode) continue;
    const stocks = getStocksForSymbols(Array.from(state.symbols), false);
    ws.send(
      JSON.stringify({
        type: 'MARKET_TICK',
        source: dataSource,
        simulationMode: false,
        marketStatus: status,
        indices: realIndices,
        stocks,
        timestamp: Date.now(),
      })
    );
  }

  const nextInterval = status.isTradingHours ? 2200 : 12000;
  pollTimer = setTimeout(scheduleLivePoll, nextInterval);
}
scheduleLivePoll();

// Simulation tick loop every 1.3s for clients with simulationMode === true
setInterval(() => {
  const simClients = Array.from(clients.entries()).filter(([ws, st]) => ws.readyState === 1 && st.simulationMode);
  if (simClients.length === 0) return;

  const unionSymbols = new Set(VN30_SYMBOLS);
  for (const [, st] of simClients) {
    for (const sym of st.symbols) unionSymbols.add(sym);
  }

  const { changed, indices } = simulator.step(Array.from(unionSymbols));
  const status = getVietnamMarketStatus();

  for (const [ws, st] of simClients) {
    const relevant = changed.filter((c) => st.symbols.has(c.symbol));
    ws.send(
      JSON.stringify({
        type: 'MARKET_TICK',
        source: dataSource === 'SSI_LIVE' ? 'SIM_ANCHORED_SSI' : 'SIM_SEED',
        simulationMode: true,
        marketStatus: status,
        indices,
        stocks: relevant,
        timestamp: Date.now(),
      })
    );
  }
}, 1300);

function getStocksForSymbols(symbols, simulationMode) {
  const sourceMap = simulationMode ? simulator.stocks : realStocks;
  const list = [];
  for (const sym of symbols) {
    const item = sourceMap.get(sym) || realStocks.get(sym);
    if (item) list.push(item);
  }
  return list;
}

// WebSocket handler
wss.on('connection', (ws) => {
  const marketStatus = getVietnamMarketStatus();
  // Auto-enable simulation outside trading hours only if client requests it; default to live real prices first
  const state = {
    simulationMode: false,
    symbols: new Set(VN30_SYMBOLS),
  };
  clients.set(ws, state);

  // Send immediate full snapshot
  ws.send(
    JSON.stringify({
      type: 'MARKET_SNAPSHOT',
      source: dataSource,
      simulationMode: state.simulationMode,
      marketStatus,
      indices: realIndices,
      stocks: getStocksForSymbols(Array.from(state.symbols), false),
      groups: SECTOR_GROUPS,
      timestamp: Date.now(),
    })
  );

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'SET_MODE') {
        state.simulationMode = Boolean(msg.simulationMode);
        if (state.simulationMode) {
          // Ensure all subscribed stocks exist in simulator
          for (const sym of state.symbols) {
            const real = realStocks.get(sym);
            if (real) simulator.ensureStock(real);
          }
        }
        const status = getVietnamMarketStatus();
        ws.send(
          JSON.stringify({
            type: 'MARKET_SNAPSHOT',
            source: state.simulationMode
              ? dataSource === 'SSI_LIVE'
                ? 'SIM_ANCHORED_SSI'
                : 'SIM_SEED'
              : dataSource,
            simulationMode: state.simulationMode,
            marketStatus: status,
            indices: state.simulationMode ? simulator.indices : realIndices,
            stocks: getStocksForSymbols(Array.from(state.symbols), state.simulationMode),
            groups: SECTOR_GROUPS,
            timestamp: Date.now(),
          })
        );
      } else if (msg.type === 'SUBSCRIBE' && Array.isArray(msg.symbols)) {
        for (const s of msg.symbols) {
          const upper = String(s).toUpperCase().trim();
          if (upper) {
            state.symbols.add(upper);
            const real = realStocks.get(upper);
            if (real) simulator.ensureStock(real);
          }
        }
        const status = getVietnamMarketStatus();
        ws.send(
          JSON.stringify({
            type: 'MARKET_SNAPSHOT',
            source: state.simulationMode
              ? dataSource === 'SSI_LIVE'
                ? 'SIM_ANCHORED_SSI'
                : 'SIM_SEED'
              : dataSource,
            simulationMode: state.simulationMode,
            marketStatus: status,
            indices: state.simulationMode ? simulator.indices : realIndices,
            stocks: getStocksForSymbols(Array.from(state.symbols), state.simulationMode),
            groups: SECTOR_GROUPS,
            timestamp: Date.now(),
          })
        );
      }
    } catch {
      // Ignore malformed messages
    }
  });

  ws.isAlive = true;
  ws.on('pong', () => {
    ws.isAlive = true;
  });

  ws.on('close', () => {
    clients.delete(ws);
  });
});

// Keep WebSocket alive behind cloud reverse proxies (Render, Cloudflare, Railway, Nginx)
setInterval(() => {
  for (const ws of clients.keys()) {
    if (ws.isAlive === false) {
      clients.delete(ws);
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    try {
      ws.ping();
    } catch {
      // ignore
    }
  }
}, 25000);

// REST API Endpoints
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    dataSource,
    stockCount: realStocks.size,
    lastRealSync,
    marketStatus: getVietnamMarketStatus(),
  });
});

app.get('/api/market/status', (_req, res) => {
  res.json({
    dataSource,
    lastRealSync,
    marketStatus: getVietnamMarketStatus(),
  });
});

app.get('/api/market/indices', (_req, res) => {
  const sim = _req.query.sim === 'true';
  res.json({
    source: dataSource,
    indices: sim ? simulator.indices : realIndices,
  });
});

app.get('/api/market/snapshot', (req, res) => {
  const sim = req.query.sim === 'true';
  const group = String(req.query.group || 'VN30');
  const customSymbols = req.query.symbols
    ? String(req.query.symbols)
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean)
    : SECTOR_GROUPS[group] || VN30_SYMBOLS;

  res.json({
    source: dataSource,
    marketStatus: getVietnamMarketStatus(),
    indices: sim ? simulator.indices : realIndices,
    stocks: getStocksForSymbols(customSymbols, sim),
    groups: SECTOR_GROUPS,
  });
});

app.get('/api/market/search', (req, res) => {
  const q = String(req.query.q || '').trim().toUpperCase();
  const pool = allHoseCache.length > 0 ? allHoseCache : Array.from(realStocks.values());

  if (!q) {
    return res.json({
      results: pool.slice(0, 30).map((s) => ({
        symbol: s.symbol,
        companyName: s.companyName,
        exchange: s.exchange,
        matchPrice: s.matchPrice,
        refPrice: s.refPrice,
        priceChangePercent: s.priceChangePercent,
      })),
    });
  }

  const matched = pool
    .filter(
      (s) =>
        s.symbol.includes(q) ||
        (s.companyName && s.companyName.toUpperCase().includes(q))
    )
    .sort((a, b) => {
      const aExact = a.symbol === q ? 0 : a.symbol.startsWith(q) ? 1 : 2;
      const bExact = b.symbol === q ? 0 : b.symbol.startsWith(q) ? 1 : 2;
      return aExact - bExact || b.totalVol - a.totalVol;
    })
    .slice(0, 25)
    .map((s) => ({
      symbol: s.symbol,
      companyName: s.companyName,
      exchange: s.exchange,
      matchPrice: s.matchPrice,
      refPrice: s.refPrice,
      priceChangePercent: s.priceChangePercent,
    }));

  res.json({ results: matched });
});

app.get('/api/market/candles/:symbol', async (req, res) => {
  const symbol = String(req.params.symbol || 'VCB').toUpperCase();
  const timeframe = String(req.query.timeframe || '15m');
  const stock = realStocks.get(symbol);

  try {
    const candles = await fetchSSICandles(symbol, timeframe, stock?.refPrice || 0);
    res.json({ symbol, timeframe, source: 'SSI_LIVE', candles });
  } catch (err) {
    console.warn(`[MarketProxy] Candle fallback for ${symbol} (${timeframe}):`, err.message);
    const candles = simulator.generateFallbackCandles(symbol, timeframe);
    res.json({ symbol, timeframe, source: 'SIMULATED', candles });
  }
});

// Serve built React Frontend (Production / Single-Server Cloud Deploy & LAN mode)
const clientDistPath = path.resolve(__dirname, '../client/dist');
if (fs.existsSync(clientDistPath)) {
  app.use(express.static(clientDistPath));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/ws')) return next();
    res.sendFile(path.join(clientDistPath, 'index.html'));
  });
}

function getLanAddresses() {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const list of Object.values(nets)) {
    for (const net of list || []) {
      if (net.family === 'IPv4' && !net.internal) ips.push(net.address);
    }
  }
  return ips;
}

server.listen(PORT, HOST, () => {
  console.log(`🚀 HOSE Paper Trading Server running at http://localhost:${PORT}`);
  for (const ip of getLanAddresses()) {
    console.log(`🌐 LAN access (cùng Wi-Fi): http://${ip}:${PORT}`);
  }
  console.log(`📡 WebSocket stream available at ws://localhost:${PORT}/ws/market`);
  if (fs.existsSync(clientDistPath)) {
    console.log(`📦 Serving production web UI from ${clientDistPath}`);
  }
});
