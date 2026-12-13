export interface OrderBookLevel {
  price: number;
  vol: number;
}

export interface StockQuote {
  symbol: string;
  companyName: string;
  exchange: string;
  refPrice: number;
  ceiling: number;
  floor: number;
  matchPrice: number;
  matchVol: number;
  priceChange: number;
  priceChangePercent: number;
  totalVol: number;
  totalVal: number;
  high: number;
  low: number;
  open: number;
  avgPrice: number;
  foreignBuy: number;
  foreignSell: number;
  session: string;
  bids: OrderBookLevel[]; // [bid1, bid2, bid3]
  asks: OrderBookLevel[]; // [ask1, ask2, ask3]
  updatedAt: number;
  isSimulated?: boolean;
}

export interface MarketIndex {
  id: string;
  name: string;
  value: number;
  prevValue: number;
  change: number;
  changePercent: number;
  totalValue: number;
  totalVolume: number;
  advances: number;
  nochanges: number;
  declines: number;
  ceiling: number;
  floor: number;
  history: number[];
}

export interface MarketStatus {
  status: 'TRADING' | 'LUNCH_BREAK' | 'CLOSED' | 'PRE_OPEN';
  session: 'ATO' | 'LO' | 'ATC' | 'BREAK' | 'CLOSED' | 'PRE_OPEN';
  label: string;
  isTradingHours: boolean;
  vnTime: string;
  vnDate: string;
}

export type Timeframe = '1m' | '5m' | '15m' | '1H' | '1D';

export interface CandleBar {
  time: number; // unix timestamp in seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type OrderSide = 'BUY' | 'SELL';
export type OrderType = 'LO' | 'MP' | 'ATO' | 'ATC';
export type OrderStatus = 'PENDING' | 'MATCHED' | 'CANCELLED';

export type EmotionTag =
  | 'Bình tĩnh'
  | 'FOMO'
  | 'Sợ hãi'
  | 'Tham lam'
  | 'Cay cú muốn gỡ'
  | 'Tự tin quá mức';

export type ReasonTag =
  | 'Phân tích kỹ thuật'
  | 'Tin tức / Cơ bản'
  | 'Bắt đáy'
  | 'Đu đỉnh / Breakout'
  | 'Chốt lời theo kế hoạch'
  | 'Cắt lỗ kỷ luật'
  | 'Trung bình giá'
  | 'Theo dòng tiền lớn';

export interface TradingPsychology {
  emotion: EmotionTag;
  reason: ReasonTag;
  note?: string;
}

export interface Order {
  id: string;
  symbol: string;
  side: OrderSide;
  type: OrderType;
  price: number; // VND (0 for MP/ATO/ATC before fill, or estimated ref)
  qty: number;
  matchedPrice?: number;
  matchedQty: number;
  status: OrderStatus;
  createdAt: number;
  matchedAt?: number;
  fee: number;
  tax: number;
  reservedCash: number; // locked cash for pending BUY
  psychology: TradingPsychology;
  tradingDay: number; // virtual/real day counter
}

/**
 * Settlement stage for T+2.5 HOSE rules:
 * 0 = T0 (bought today)
 * 1 = T1 (bought yesterday)
 * 2 = T2 morning (settles afternoon T+2 at 13:00)
 * 3 = Settled / Available to sell
 */
export interface HoldingLot {
  id: string;
  qty: number;
  buyPrice: number;
  boughtAt: number;
  boughtDate: string; // YYYY-MM-DD (ICT)
  stage: 0 | 1 | 2 | 3;
}

export interface Holding {
  symbol: string;
  lots: HoldingLot[];
  avgCost: number; // weighted average cost including buy fee
}

export interface TradeRecord {
  id: string;
  orderId: string;
  symbol: string;
  side: OrderSide;
  type: OrderType;
  price: number;
  qty: number;
  value: number;
  fee: number;
  tax: number;
  realizedPnl?: number; // defined on SELL
  realizedPnlPercent?: number;
  executedAt: number;
  psychology: TradingPsychology;
}

export interface EquityPoint {
  timestamp: number;
  label: string;
  nav: number;
  navReturnPct: number;
  vnIndex: number;
  vnIndexReturnPct: number;
}

export interface AccountSettings {
  initialCapital: number;
  tPlusEnabled: boolean; // true = HOSE T+2.5, false = T+0
  feeRate: number; // default 0.0015 (0.15%)
  sellTaxRate: number; // default 0.001 (0.10%)
  hasCompletedOnboarding: boolean;
}

export interface AccountState {
  cash: number; // free available cash (buying power)
  lockedCash: number; // reserved for pending BUY orders
  totalDeposited: number; // initialCapital + extra deposits
  holdings: Record<string, Holding>;
  orders: Order[];
  trades: TradeRecord[];
  equityHistory: EquityPoint[];
  initialVnIndex: number;
  virtualDayOffset: number; // allows advancing T0->T1->T2->Available during after-hours practice
  settings: AccountSettings;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  title: string;
  description?: string;
}

export interface StockSearchResult {
  symbol: string;
  companyName: string;
  exchange: string;
  matchPrice: number;
  refPrice: number;
  priceChangePercent: number;
}
