import https from 'https';
import { calcCeiling, calcFloor } from './hoseRules.js';

const SSI_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  Accept: 'application/json',
  Origin: 'https://iboard.ssi.com.vn',
  Referer: 'https://iboard.ssi.com.vn/',
};

const relaxedAgent = new https.Agent({ rejectUnauthorized: false });
let useRelaxedTlsForSsi = false;

function httpsGetJson(url, timeoutMs, rejectUnauthorized) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        headers: SSI_HEADERS,
        timeout: timeoutMs,
        agent: rejectUnauthorized ? undefined : relaxedAgent,
      },
      (res) => {
        if (res.statusCode < 200 || res.statusCode >= 300) {
          res.resume();
          return reject(new Error(`HTTP ${res.statusCode}`));
        }
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          try {
            resolve(JSON.parse(body));
          } catch (e) {
            reject(e);
          }
        });
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error('Request timeout'));
    });
    req.on('error', reject);
  });
}

async function fetchJson(url, timeoutMs = 7000) {
  const strict = !useRelaxedTlsForSsi;
  try {
    return await httpsGetJson(url, timeoutMs, strict);
  } catch (err) {
    const code = err?.code || err?.cause?.code || '';
    if (
      strict &&
      (code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' ||
        code === 'CERT_HAS_EXPIRED' ||
        code === 'SELF_SIGNED_CERT_IN_CHAIN')
    ) {
      useRelaxedTlsForSsi = true;
      return await httpsGetJson(url, timeoutMs, false);
    }
    throw err;
  }
}

export function normalizeSSIStock(raw) {
  const refPrice = Number(raw.refPrice || raw.priorClosePrice || 0);
  const ceiling = Number(raw.ceiling || calcCeiling(refPrice));
  const floor = Number(raw.floor || calcFloor(refPrice));

  let matchPrice = Number(raw.matchedPrice || 0);
  let matchVol = Number(raw.matchedVolume || 0);
  if (matchPrice === 0) {
    matchPrice = Number(raw.expectedMatchedPrice || refPrice);
    matchVol = Number(raw.expectedMatchedVolume || 0);
  }

  const priceChange = matchPrice > 0 && refPrice > 0 ? matchPrice - refPrice : Number(raw.priceChange || 0);
  const priceChangePercent =
    refPrice > 0 ? Number(((priceChange / refPrice) * 100).toFixed(2)) : Number(raw.priceChangePercent || 0);

  const bids = [
    { price: Number(raw.best1Bid || 0), vol: Number(raw.best1BidVol || 0) },
    { price: Number(raw.best2Bid || 0), vol: Number(raw.best2BidVol || 0) },
    { price: Number(raw.best3Bid || 0), vol: Number(raw.best3BidVol || 0) },
  ];

  const asks = [
    { price: Number(raw.best1Offer || 0), vol: Number(raw.best1OfferVol || 0) },
    { price: Number(raw.best2Offer || 0), vol: Number(raw.best2OfferVol || 0) },
    { price: Number(raw.best3Offer || 0), vol: Number(raw.best3OfferVol || 0) },
  ];

  const high = Number(raw.highest || 0) || matchPrice;
  const low = Number(raw.lowest || 0) || matchPrice;

  return {
    symbol: String(raw.stockSymbol || '').toUpperCase(),
    companyName: raw.companyNameVi || raw.companyNameEn || raw.stockSymbol,
    exchange: String(raw.exchange || 'HOSE').toUpperCase(),
    refPrice,
    ceiling,
    floor,
    matchPrice,
    matchVol,
    priceChange,
    priceChangePercent,
    totalVol: Number(raw.nmTotalTradedQty || raw.stockVol || 0),
    totalVal: Number(raw.nmTotalTradedValue || 0),
    high,
    low,
    open: Number(raw.openPrice || refPrice),
    avgPrice: Number(raw.avgPrice || matchPrice),
    foreignBuy: Number(raw.buyForeignQtty || 0),
    foreignSell: Number(raw.sellForeignQtty || 0),
    session: raw.exchangeSession || raw.session || 'LO',
    bids,
    asks,
    updatedAt: Date.now(),
    isSimulated: false,
  };
}

export async function fetchSSIVN30() {
  const json = await fetchJson('https://iboard-query.ssi.com.vn/stock/group/VN30');
  if (!json?.data || !Array.isArray(json.data)) throw new Error('Invalid SSI VN30 response');
  return json.data.filter((d) => d.stockSymbol).map(normalizeSSIStock);
}

export async function fetchSSIAllHOSE() {
  const json = await fetchJson('https://iboard-query.ssi.com.vn/stock/exchange/hose', 10000);
  if (!json?.data || !Array.isArray(json.data)) throw new Error('Invalid SSI HOSE response');
  // Filter regular stocks (3-letter stock symbols on MAIN board, excluding covered warrants/bonds)
  return json.data
    .filter((d) => d.stockSymbol && d.stockSymbol.length === 3 && d.stockType === 's')
    .map(normalizeSSIStock);
}

const INDEX_CONFIG = [
  { id: 'VNINDEX', name: 'VN-INDEX' },
  { id: 'VN30', name: 'VN30' },
  { id: 'HNXIndex', name: 'HNX-INDEX' },
  { id: 'HNXUpcomIndex', name: 'UPCOM' },
];

export async function fetchSSIIndices(prevIndices = {}) {
  const results = await Promise.allSettled(
    INDEX_CONFIG.map(async ({ id, name }) => {
      const json = await fetchJson(`https://iboard-query.ssi.com.vn/exchange-index/${id}`, 6000);
      const d = json?.data;
      if (!d || typeof d.indexValue !== 'number') throw new Error(`Invalid index ${id}`);
      const prevHist = prevIndices[id]?.history || [d.prevIndexValue || d.chartOpen || d.indexValue];
      const nextHist =
        prevHist[prevHist.length - 1] === d.indexValue
          ? prevHist
          : [...prevHist.slice(-39), Number(d.indexValue.toFixed(2))];

      return {
        id,
        name,
        value: Number(d.indexValue.toFixed(2)),
        prevValue: Number((d.prevIndexValue || d.indexValue).toFixed(2)),
        change: Number((d.change || 0).toFixed(2)),
        changePercent: Number((d.changePercent || 0).toFixed(2)),
        totalValue: Number(d.allValue || d.totalValue || 0),
        totalVolume: Number(d.allQty || d.totalQtty || 0),
        advances: Number(d.advances || 0),
        nochanges: Number(d.nochanges || 0),
        declines: Number(d.declines || 0),
        ceiling: Number(d.ceiling || 0),
        floor: Number(d.floor || 0),
        history: nextHist,
      };
    })
  );

  const output = { ...prevIndices };
  let successCount = 0;
  for (const res of results) {
    if (res.status === 'fulfilled') {
      output[res.value.id] = res.value;
      successCount++;
    }
  }
  if (successCount === 0) throw new Error('Failed to fetch all SSI indices');
  return output;
}

const RES_MAP = {
  '1m': { ssiRes: '1', lookbackSec: 86400 * 5 },
  '5m': { ssiRes: '5', lookbackSec: 86400 * 14 },
  '15m': { ssiRes: '15', lookbackSec: 86400 * 30 },
  '1H': { ssiRes: '60', lookbackSec: 86400 * 90 },
  '1D': { ssiRes: '1D', lookbackSec: 86400 * 365 },
};

export async function fetchSSICandles(symbol, timeframe = '15m', refPriceHint = 0) {
  const cfg = RES_MAP[timeframe] || RES_MAP['15m'];
  const to = Math.floor(Date.now() / 1000);
  const from = to - cfg.lookbackSec;
  const url = `https://iboard-api.ssi.com.vn/statistics/charts/history?resolution=${cfg.ssiRes}&symbol=${encodeURIComponent(
    symbol.toUpperCase()
  )}&from=${from}&to=${to}`;

  const json = await fetchJson(url, 8000);
  const d = json?.data;
  if (!d || !Array.isArray(d.t) || d.t.length === 0) {
    throw new Error('No candle data from SSI');
  }

  // SSI chart API sometimes returns prices in 1,000 VND units (e.g. 62.5 instead of 62500).
  // Auto-detect scale by comparing last close to refPriceHint.
  const lastClose = Number(d.c[d.c.length - 1] || 0);
  const multiplier = lastClose > 0 && lastClose < 1000 && (refPriceHint >= 1000 || refPriceHint === 0) ? 1000 : 1;

  const candles = [];
  let prevTime = -1;
  for (let i = 0; i < d.t.length; i++) {
    const time = Number(d.t[i]);
    if (!Number.isFinite(time) || time <= prevTime) continue;
    prevTime = time;
    const open = Math.round(Number(d.o[i]) * multiplier);
    const high = Math.round(Number(d.h[i]) * multiplier);
    const low = Math.round(Number(d.l[i]) * multiplier);
    const close = Math.round(Number(d.c[i]) * multiplier);
    const volume = Math.round(Number(d.v[i] || 0));
    if (open > 0 && close > 0) {
      candles.push({ time, open, high, low, close, volume });
    }
  }
  return candles;
}
