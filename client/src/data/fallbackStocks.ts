import type { CandleBar, MarketIndex, MarketStatus, StockQuote, Timeframe } from '../types/market';
import { calcCeiling, calcFloor, stepHosePrice } from '../utils/hose';

export const DEFAULT_SECTOR_GROUPS: Record<string, string[]> = {
  VN30: [
    'ACB', 'BCM', 'BID', 'BVH', 'CTG', 'FPT', 'GAS', 'GVR', 'HDB', 'HPG',
    'LPB', 'MBB', 'MSN', 'MWG', 'PLX', 'SAB', 'SHB', 'SSB', 'SSI', 'STB',
    'TCB', 'TPB', 'VCB', 'VHM', 'VIB', 'VIC', 'VJC', 'VNM', 'VPB', 'VRE',
  ],
  'Ngân hàng': ['VCB', 'BID', 'CTG', 'TCB', 'MBB', 'ACB', 'VPB', 'STB', 'HDB', 'TPB', 'VIB', 'SHB', 'LPB', 'SSB'],
  'Chứng khoán': ['SSI', 'VND', 'VCI', 'HCM', 'VIX'],
  'Bất động sản': ['VHM', 'VIC', 'VRE', 'NVL', 'DIG', 'DXG', 'PDR', 'KBC'],
  'Thép & VL': ['HPG', 'HSG', 'NKG'],
  'Công nghệ & Bán lẻ': ['FPT', 'MWG', 'PNJ', 'DGC'],
};

const SEED_LIST: [string, string, number, number][] = [
  ['VCB', 'Ngân hàng TMCP Ngoại thương Việt Nam', 92500, 1450000],
  ['BID', 'Ngân hàng TMCP Đầu tư và Phát triển VN', 48200, 1820000],
  ['CTG', 'Ngân hàng TMCP Công Thương Việt Nam', 37600, 4210000],
  ['TCB', 'Ngân hàng TMCP Kỹ Thương Việt Nam', 24800, 9650000],
  ['MBB', 'Ngân hàng TMCP Quân Đội', 25400, 11200000],
  ['ACB', 'Ngân hàng TMCP Á Châu', 25900, 6540000],
  ['VPB', 'Ngân hàng TMCP Việt Nam Thịnh Vượng', 19450, 14300000],
  ['STB', 'Ngân hàng TMCP Sài Gòn Thương Tín', 35200, 8910000],
  ['HDB', 'Ngân hàng TMCP Phát triển TP.HCM', 23800, 5120000],
  ['TPB', 'Ngân hàng TMCP Tiên Phong', 16900, 7450000],
  ['VIB', 'Ngân hàng TMCP Quốc Tế Việt Nam', 19800, 5600000],
  ['SHB', 'Ngân hàng TMCP Sài Gòn - Hà Nội', 10750, 18400000],
  ['LPB', 'Ngân hàng TMCP Lộc Phát Việt Nam', 32400, 2900000],
  ['SSB', 'Ngân hàng TMCP Đông Nam Á', 18200, 1850000],
  ['HPG', 'CTCP Tập đoàn Hòa Phát', 27350, 22450000],
  ['FPT', 'CTCP FPT', 142500, 3850000],
  ['MWG', 'CTCP Đầu tư Thế Giới Di Động', 62800, 6120000],
  ['SSI', 'CTCP Chứng khoán SSI', 26100, 15200000],
  ['VHM', 'CTCP Vinhomes', 41500, 7800000],
  ['VIC', 'Tập đoàn Vingroup - CTCP', 42800, 3200000],
  ['VRE', 'CTCP Vincom Retail', 18350, 6400000],
  ['VNM', 'CTCP Sữa Việt Nam', 65400, 2750000],
  ['MSN', 'CTCP Tập đoàn Masan', 73200, 3410000],
  ['GAS', 'Tổng Công ty Khí Việt Nam - CTCP', 69800, 980000],
  ['PLX', 'Tập đoàn Xăng dầu Việt Nam', 41200, 1150000],
  ['GVR', 'Tập đoàn Công nghiệp Cao su Việt Nam', 31800, 2450000],
  ['BCM', 'Tổng Công ty Đầu tư và Phát triển Công nghiệp', 68500, 620000],
  ['BVH', 'Tập đoàn Bảo Việt', 48900, 840000],
  ['SAB', 'Tổng CTCP Bia - Rượu - Nước giải khát Sài Gòn', 56200, 690000],
  ['VJC', 'CTCP Hàng không Vietjet', 102400, 760000],
  ['VND', 'CTCP Chứng khoán VNDIRECT', 14200, 12800000],
  ['VCI', 'CTCP Chứng khoán Vietcap', 35600, 5900000],
  ['HCM', 'CTCP Chứng khoán TP.HCM', 29800, 6100000],
  ['VIX', 'CTCP Chứng khoán VIX', 11400, 19500000],
  ['DIG', 'Tổng CTCP Đầu tư Phát triển Xây dựng', 21600, 11200000],
  ['DXG', 'CTCP Tập đoàn Đất Xanh', 16450, 14100000],
  ['NVL', 'CTCP Tập đoàn Đầu tư Địa ốc No Va', 10950, 16300000],
  ['PDR', 'CTCP Phát triển Bất động sản Phát Đạt', 21300, 7400000],
  ['HSG', 'CTCP Tập đoàn Hoa Sen', 19950, 8300000],
  ['NKG', 'CTCP Thép Nam Kim', 17600, 6750000],
  ['DGC', 'CTCP Tập đoàn Hóa chất Đức Giang', 112000, 2150000],
  ['PNJ', 'CTCP Vàng bạc Đá quý Phú Nhuận', 96800, 1180000],
  ['KBC', 'Tổng Công ty Phát triển Đô thị Kinh Bắc', 29400, 5600000],
];

export function buildClientFallbackStocks(): Record<string, StockQuote> {
  const map: Record<string, StockQuote> = {};
  const now = Date.now();
  for (const [symbol, companyName, refPrice, totalVol] of SEED_LIST) {
    const ceiling = calcCeiling(refPrice);
    const floor = calcFloor(refPrice);
    const bids = [0, 1, 2].map((i) => ({
      price: Math.max(floor, stepHosePrice(refPrice, -(i + 1))),
      vol: (Math.floor(Math.random() * 500) + 30) * 100,
    }));
    const asks = [0, 1, 2].map((i) => ({
      price: Math.min(ceiling, stepHosePrice(refPrice, i)),
      vol: (Math.floor(Math.random() * 500) + 30) * 100,
    }));
    map[symbol] = {
      symbol,
      companyName,
      exchange: 'HOSE',
      refPrice,
      ceiling,
      floor,
      matchPrice: refPrice,
      matchVol: (Math.floor(Math.random() * 40) + 5) * 100,
      priceChange: 0,
      priceChangePercent: 0,
      totalVol,
      totalVal: totalVol * refPrice,
      high: Math.min(ceiling, stepHosePrice(refPrice, 2)),
      low: Math.max(floor, stepHosePrice(refPrice, -2)),
      open: refPrice,
      avgPrice: refPrice,
      foreignBuy: Math.floor(totalVol * 0.08),
      foreignSell: Math.floor(totalVol * 0.07),
      session: 'LO',
      bids,
      asks,
      updatedAt: now,
      isSimulated: true,
    };
  }
  return map;
}

export function buildClientFallbackIndices(): Record<string, MarketIndex> {
  return {
    VNINDEX: {
      id: 'VNINDEX',
      name: 'VN-INDEX',
      value: 1278.45,
      prevValue: 1274.12,
      change: 4.33,
      changePercent: 0.34,
      totalValue: 16450000000000,
      totalVolume: 712400000,
      advances: 231,
      nochanges: 74,
      declines: 168,
      ceiling: 12,
      floor: 3,
      history: [1274.1, 1275.4, 1273.8, 1276.2, 1277.0, 1276.5, 1278.9, 1278.45],
    },
    VN30: {
      id: 'VN30',
      name: 'VN30',
      value: 1346.8,
      prevValue: 1341.2,
      change: 5.6,
      changePercent: 0.42,
      totalValue: 7890000000000,
      totalVolume: 268100000,
      advances: 19,
      nochanges: 3,
      declines: 8,
      ceiling: 1,
      floor: 0,
      history: [1341.2, 1342.8, 1341.9, 1344.0, 1345.1, 1344.7, 1347.2, 1346.8],
    },
    HNXIndex: {
      id: 'HNXIndex',
      name: 'HNX-INDEX',
      value: 229.64,
      prevValue: 228.91,
      change: 0.73,
      changePercent: 0.32,
      totalValue: 1320000000000,
      totalVolume: 64200000,
      advances: 94,
      nochanges: 62,
      declines: 71,
      ceiling: 8,
      floor: 2,
      history: [228.9, 229.1, 228.7, 229.0, 229.4, 229.2, 229.8, 229.64],
    },
    HNXUpcomIndex: {
      id: 'HNXUpcomIndex',
      name: 'UPCOM',
      value: 93.18,
      prevValue: 93.35,
      change: -0.17,
      changePercent: -0.18,
      totalValue: 640000000000,
      totalVolume: 42100000,
      advances: 132,
      nochanges: 98,
      declines: 141,
      ceiling: 14,
      floor: 6,
      history: [93.35, 93.4, 93.28, 93.25, 93.15, 93.22, 93.19, 93.18],
    },
  };
}

export function getLocalMarketStatus(): MarketStatus {
  const vn = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' }));
  const day = vn.getDay();
  const min = vn.getHours() * 60 + vn.getMinutes();
  const pad = (n: number) => String(n).padStart(2, '0');
  const vnTime = `${pad(vn.getHours())}:${pad(vn.getMinutes())}:${pad(vn.getSeconds())}`;
  const vnDate = `${vn.getFullYear()}-${pad(vn.getMonth() + 1)}-${pad(vn.getDate())}`;

  if (day === 0 || day === 6) {
    return { status: 'CLOSED', session: 'CLOSED', label: 'Đóng cửa (Cuối tuần)', isTradingHours: false, vnTime, vnDate };
  }
  if (min < 540) return { status: 'PRE_OPEN', session: 'PRE_OPEN', label: 'Chưa mở cửa', isTradingHours: false, vnTime, vnDate };
  if (min < 555) return { status: 'TRADING', session: 'ATO', label: 'Đang giao dịch (ATO)', isTradingHours: true, vnTime, vnDate };
  if (min < 690) return { status: 'TRADING', session: 'LO', label: 'Đang giao dịch', isTradingHours: true, vnTime, vnDate };
  if (min < 780) return { status: 'LUNCH_BREAK', session: 'BREAK', label: 'Nghỉ trưa', isTradingHours: false, vnTime, vnDate };
  if (min < 870) return { status: 'TRADING', session: 'LO', label: 'Đang giao dịch', isTradingHours: true, vnTime, vnDate };
  if (min < 885) return { status: 'TRADING', session: 'ATC', label: 'Đang giao dịch (ATC)', isTradingHours: true, vnTime, vnDate };
  return { status: 'CLOSED', session: 'CLOSED', label: 'Đóng cửa', isTradingHours: false, vnTime, vnDate };
}

export function generateSyntheticCandles(anchorPrice: number, timeframe: Timeframe): CandleBar[] {
  const stepMap: Record<Timeframe, number> = { '1m': 60, '5m': 300, '15m': 900, '1H': 3600, '1D': 86400 };
  const step = stepMap[timeframe];
  const nowSec = Math.floor(Date.now() / 1000);
  const bars: CandleBar[] = [];
  let price = anchorPrice * 0.96;

  for (let i = 110; i >= 1; i--) {
    const time = Math.floor((nowSec - i * step) / step) * step;
    const open = Math.round(price / 50) * 50;
    const drift = (anchorPrice - price) * 0.04;
    const close = Math.max(1000, Math.round((open + drift + (Math.random() - 0.5) * anchorPrice * 0.014) / 50) * 50);
    const high = Math.max(open, close) + Math.round((Math.random() * anchorPrice * 0.005) / 50) * 50;
    const low = Math.max(1000, Math.min(open, close) - Math.round((Math.random() * anchorPrice * 0.005) / 50) * 50);
    bars.push({
      time,
      open,
      high,
      low,
      close,
      volume: (Math.floor(Math.random() * 800) + 120) * 100,
    });
    price = close;
  }
  if (bars.length > 0) {
    bars[bars.length - 1].close = anchorPrice;
    bars[bars.length - 1].high = Math.max(bars[bars.length - 1].high, anchorPrice);
    bars[bars.length - 1].low = Math.min(bars[bars.length - 1].low, anchorPrice);
  }
  return bars;
}

export function stepClientFallbackTick(
  stocks: Record<string, StockQuote>,
  indices: Record<string, MarketIndex>
): { updatedStocks: StockQuote[]; updatedIndices: Record<string, MarketIndex> } {
  const updatedStocks: StockQuote[] = [];
  const now = Date.now();
  let sumMove = 0;
  let countMove = 0;

  for (const s of Object.values(stocks)) {
    if (Math.random() > 0.42) continue;
    const cur = s.matchPrice || s.refPrice;
    const dev = (cur - s.refPrice) / s.refPrice;
    const shock = (Math.random() - 0.5) * 2.2 - dev * 2.0;
    const step = shock > 0.65 ? 1 : shock < -0.65 ? -1 : 0;
    let nextPrice = step !== 0 ? stepHosePrice(cur, step) : cur;
    nextPrice = Math.min(s.ceiling, Math.max(s.floor, nextPrice));

    const matchVol = (Math.floor(Math.random() * 60) + 2) * 100;
    const priceChange = nextPrice - s.refPrice;
    const priceChangePercent = Number(((priceChange / s.refPrice) * 100).toFixed(2));

    const bids = [0, 1, 2].map((i) => {
      const p = stepHosePrice(nextPrice, -(i + 1));
      return p >= s.floor
        ? { price: p, vol: (Math.floor(Math.random() * 500) + 20) * 100 }
        : { price: 0, vol: 0 };
    });
    const asks = [0, 1, 2].map((i) => {
      const p = stepHosePrice(nextPrice, i);
      return p <= s.ceiling
        ? { price: p, vol: (Math.floor(Math.random() * 500) + 20) * 100 }
        : { price: 0, vol: 0 };
    });

    updatedStocks.push({
      ...s,
      matchPrice: nextPrice,
      matchVol,
      priceChange,
      priceChangePercent,
      totalVol: s.totalVol + matchVol,
      totalVal: s.totalVal + matchVol * nextPrice,
      high: Math.max(s.high, nextPrice),
      low: Math.min(s.low, nextPrice),
      bids,
      asks,
      updatedAt: now,
      isSimulated: true,
    });
    sumMove += (nextPrice - cur) / cur;
    countMove++;
  }

  const avg = countMove > 0 ? sumMove / countMove : 0;
  const updatedIndices: Record<string, MarketIndex> = {};
  for (const [k, idx] of Object.entries(indices)) {
    const nextVal = Number((idx.value * (1 + avg * 0.8 + (Math.random() - 0.5) * 0.0004)).toFixed(2));
    const change = Number((nextVal - idx.prevValue).toFixed(2));
    updatedIndices[k] = {
      ...idx,
      value: nextVal,
      change,
      changePercent: Number(((change / idx.prevValue) * 100).toFixed(2)),
      totalValue: idx.totalValue + Math.round(Math.random() * 14000000000),
      history: [...idx.history.slice(-39), nextVal],
    };
  }

  return { updatedStocks, updatedIndices };
}
