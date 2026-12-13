import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AccountSettings,
  AccountState,
  Holding,
  HoldingLot,
  MarketIndex,
  MarketStatus,
  Order,
  OrderSide,
  OrderType,
  StockQuote,
  ToastMessage,
  TradeRecord,
  TradingPsychology,
} from '../types/market';
import { accountStorage } from '../services/storageService';
import {
  countBusinessDaysBetween,
  formatPriceBoard,
  formatVnd,
  getTodayVnDateString,
  isVnAfternoonSession,
  validateHoseLot,
  validateHoseOrderPrice,
} from '../utils/hose';

const DEFAULT_CAPITAL = 100_000_000; // 100 triệu VND

export function createInitialAccountState(
  capital = DEFAULT_CAPITAL,
  vnIndex = 1278.45,
  hasCompletedOnboarding = false
): AccountState {
  const now = Date.now();
  return {
    cash: capital,
    lockedCash: 0,
    totalDeposited: capital,
    holdings: {},
    orders: [],
    trades: [],
    equityHistory: [
      {
        timestamp: now,
        label: new Date(now).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
        nav: capital,
        navReturnPct: 0,
        vnIndex,
        vnIndexReturnPct: 0,
      },
    ],
    initialVnIndex: vnIndex,
    virtualDayOffset: 0,
    settings: {
      initialCapital: capital,
      tPlusEnabled: true,
      feeRate: 0.0015,
      sellTaxRate: 0.001,
      hasCompletedOnboarding,
    },
  };
}

/**
 * Compute effective settlement breakdown for a holding given T+2.5 setting & virtualDayOffset.
 */
export function computeHoldingBreakdown(
  holding: Holding | undefined,
  tPlusEnabled: boolean,
  virtualDayOffset: number,
  pendingOrders: Order[],
  symbol: string
) {
  if (!holding || holding.lots.length === 0) {
    return { total: 0, available: 0, lockedForSell: 0, t0: 0, t1: 0, t2: 0 };
  }

  const today = getTodayVnDateString();
  const isAfternoon = isVnAfternoonSession();

  let total = 0;
  let availableRaw = 0;
  let t0 = 0;
  let t1 = 0;
  let t2 = 0;

  for (const lot of holding.lots) {
    if (lot.qty <= 0) continue;
    total += lot.qty;

    if (!tPlusEnabled || lot.stage === 3) {
      availableRaw += lot.qty;
      continue;
    }

    const bizDays = countBusinessDaysBetween(lot.boughtDate, today) + virtualDayOffset;
    const effectiveStage = lot.stage + bizDays;

    if (effectiveStage >= 3 || (effectiveStage === 2 && isAfternoon)) {
      availableRaw += lot.qty;
    } else if (effectiveStage === 2) {
      t2 += lot.qty;
    } else if (effectiveStage === 1) {
      t1 += lot.qty;
    } else {
      t0 += lot.qty;
    }
  }

  // Subtract shares reserved in pending SELL orders
  const lockedForSell = pendingOrders
    .filter((o) => o.symbol === symbol && o.side === 'SELL' && o.status === 'PENDING')
    .reduce((sum, o) => sum + (o.qty - o.matchedQty), 0);

  return {
    total,
    available: Math.max(0, availableRaw - lockedForSell),
    lockedForSell,
    t0,
    t1,
    t2,
  };
}

function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Execute a matched order against account state immutably.
 */
function applyMatchToState(
  prev: AccountState,
  order: Order,
  execPrice: number,
  vnIndexVal: number
): { nextState: AccountState; trade: TradeRecord } {
  const now = Date.now();
  const grossValue = execPrice * order.qty;
  const fee = Math.round(grossValue * prev.settings.feeRate);
  const tax = order.side === 'SELL' ? Math.round(grossValue * prev.settings.sellTaxRate) : 0;

  let cash = prev.cash;
  let lockedCash = prev.lockedCash;
  const holdings: Record<string, Holding> = { ...prev.holdings };
  let realizedPnl: number | undefined;
  let realizedPnlPercent: number | undefined;

  if (order.side === 'BUY') {
    const actualDebit = grossValue + fee;
    // Release lockedCash and settle difference back to free cash
    const refund = order.reservedCash - actualDebit;
    lockedCash = Math.max(0, lockedCash - order.reservedCash);
    cash = cash + refund;

    const existing = holdings[order.symbol];
    const existingQty = existing ? existing.lots.reduce((s, l) => s + l.qty, 0) : 0;
    const prevTotalCost = existing ? existing.avgCost * existingQty : 0;
    const newTotalQty = existingQty + order.qty;
    const newAvgCost = newTotalQty > 0 ? (prevTotalCost + grossValue + fee) / newTotalQty : execPrice;

    const newLot: HoldingLot = {
      id: uid('lot'),
      qty: order.qty,
      buyPrice: execPrice,
      boughtAt: now,
      boughtDate: getTodayVnDateString(),
      stage: prev.settings.tPlusEnabled ? 0 : 3,
    };

    holdings[order.symbol] = {
      symbol: order.symbol,
      avgCost: Number(newAvgCost.toFixed(2)),
      lots: [...(existing?.lots || []), newLot],
    };
  } else {
    // SELL: deduct FIFO from available (settled) lots first
    const existing = holdings[order.symbol];
    const avgCost = existing?.avgCost || execPrice;
    const costBasis = avgCost * order.qty;
    const netProceeds = grossValue - fee - tax;
    realizedPnl = Math.round(netProceeds - costBasis);
    realizedPnlPercent = costBasis > 0 ? Number(((realizedPnl / costBasis) * 100).toFixed(2)) : 0;

    cash += netProceeds;

    if (existing) {
      let remainingToDeduct = order.qty;
      const today = getTodayVnDateString();
      const isAfternoon = isVnAfternoonSession();
      const updatedLots: HoldingLot[] = [];

      for (const lot of existing.lots) {
        const bizDays = countBusinessDaysBetween(lot.boughtDate, today) + prev.virtualDayOffset;
        const effStage = lot.stage + bizDays;
        const isSettled = !prev.settings.tPlusEnabled || lot.stage === 3 || effStage >= 3 || (effStage === 2 && isAfternoon);

        if (remainingToDeduct > 0 && isSettled) {
          if (lot.qty <= remainingToDeduct) {
            remainingToDeduct -= lot.qty;
            continue; // lot fully sold
          } else {
            updatedLots.push({ ...lot, qty: lot.qty - remainingToDeduct });
            remainingToDeduct = 0;
            continue;
          }
        }
        updatedLots.push(lot);
      }

      if (updatedLots.length === 0) {
        delete holdings[order.symbol];
      } else {
        holdings[order.symbol] = { ...existing, lots: updatedLots };
      }
    }
  }

  const matchedOrder: Order = {
    ...order,
    status: 'MATCHED',
    matchedPrice: execPrice,
    matchedQty: order.qty,
    matchedAt: now,
    fee,
    tax,
    reservedCash: 0,
  };

  const trade: TradeRecord = {
    id: uid('trd'),
    orderId: order.id,
    symbol: order.symbol,
    side: order.side,
    type: order.type,
    price: execPrice,
    qty: order.qty,
    value: grossValue,
    fee,
    tax,
    realizedPnl,
    realizedPnlPercent,
    executedAt: now,
    psychology: order.psychology,
  };

  const existingOrderIdx = prev.orders.findIndex((o) => o.id === order.id);
  const nextOrders =
    existingOrderIdx >= 0
      ? prev.orders.map((o) => (o.id === order.id ? matchedOrder : o))
      : [matchedOrder, ...prev.orders];

  const nextState: AccountState = {
    ...prev,
    cash: Math.round(cash),
    lockedCash: Math.round(lockedCash),
    holdings,
    orders: nextOrders,
    trades: [trade, ...prev.trades],
    initialVnIndex: prev.initialVnIndex || vnIndexVal,
  };

  return { nextState, trade };
}

export function useTradingStore(
  stocks: Record<string, StockQuote>,
  indices: Record<string, MarketIndex>,
  marketStatus: MarketStatus,
  simulationMode: boolean
) {
  const [account, setAccount] = useState<AccountState>(() => {
    const saved = accountStorage.load();
    if (saved) return saved;
    return createInitialAccountState(DEFAULT_CAPITAL, indices.VNINDEX?.value || 1278.45, false);
  });

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback(
    (type: ToastMessage['type'], title: string, description?: string) => {
      const id = uid('toast');
      setToasts((prev) => [{ id, type, title, description }, ...prev].slice(0, 5));
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Persist to LocalStorage on every change
  useEffect(() => {
    accountStorage.save(account);
  }, [account]);

  // Compute real-time portfolio valuation (NAV & P&L)
  const valuation = useMemo(() => {
    let stockMarketValue = 0;
    let totalCostBasis = 0;

    for (const h of Object.values(account.holdings)) {
      const qty = h.lots.reduce((s, l) => s + l.qty, 0);
      if (qty <= 0) continue;
      const quote = stocks[h.symbol];
      const marketPrice = quote?.matchPrice || quote?.refPrice || h.avgCost;
      stockMarketValue += qty * marketPrice;
      totalCostBasis += qty * h.avgCost;
    }

    const totalCash = account.cash + account.lockedCash;
    const nav = Math.round(totalCash + stockMarketValue);
    const totalPnl = Math.round(nav - account.totalDeposited);
    const totalPnlPct =
      account.totalDeposited > 0 ? Number(((totalPnl / account.totalDeposited) * 100).toFixed(2)) : 0;
    const unrealizedPnl = Math.round(stockMarketValue - totalCostBasis);
    const unrealizedPnlPct =
      totalCostBasis > 0 ? Number(((unrealizedPnl / totalCostBasis) * 100).toFixed(2)) : 0;

    return {
      nav,
      totalCash,
      availableCash: account.cash,
      lockedCash: account.lockedCash,
      stockMarketValue: Math.round(stockMarketValue),
      totalPnl,
      totalPnlPct,
      unrealizedPnl,
      unrealizedPnlPct,
    };
  }, [account, stocks]);

  // Auto-match pending orders whenever live/simulated prices tick!
  const stocksRef = useRef(stocks);
  stocksRef.current = stocks;

  useEffect(() => {
    const pending = account.orders.filter((o) => o.status === 'PENDING');
    if (pending.length === 0) return;

    const vnIndexVal = indices.VNINDEX?.value || account.initialVnIndex || 1278.45;
    let matchedEvents: { order: Order; execPrice: number }[] = [];

    for (const ord of pending) {
      const q = stocks[ord.symbol];
      if (!q) continue;
      const ask1 = q.asks[0]?.price || 0;
      const bid1 = q.bids[0]?.price || 0;
      const matchP = q.matchPrice || q.refPrice;

      if (ord.side === 'BUY') {
        if (ord.type === 'LO') {
          if (ask1 > 0 && ord.price >= ask1) {
            matchedEvents.push({ order: ord, execPrice: ask1 });
          } else if (matchP > 0 && ord.price > matchP) {
            matchedEvents.push({ order: ord, execPrice: matchP });
          }
        } else if (ord.type === 'MP') {
          if (ask1 > 0) matchedEvents.push({ order: ord, execPrice: ask1 });
        } else if (ord.type === 'ATO' && (marketStatus.session === 'ATO' || simulationMode)) {
          if (matchP > 0) matchedEvents.push({ order: ord, execPrice: matchP });
        } else if (ord.type === 'ATC' && (marketStatus.session === 'ATC' || simulationMode)) {
          if (matchP > 0) matchedEvents.push({ order: ord, execPrice: matchP });
        }
      } else {
        if (ord.type === 'LO') {
          if (bid1 > 0 && ord.price <= bid1) {
            matchedEvents.push({ order: ord, execPrice: bid1 });
          } else if (matchP > 0 && ord.price < matchP) {
            matchedEvents.push({ order: ord, execPrice: matchP });
          }
        } else if (ord.type === 'MP') {
          if (bid1 > 0) matchedEvents.push({ order: ord, execPrice: bid1 });
        } else if (ord.type === 'ATO' && (marketStatus.session === 'ATO' || simulationMode)) {
          if (matchP > 0) matchedEvents.push({ order: ord, execPrice: matchP });
        } else if (ord.type === 'ATC' && (marketStatus.session === 'ATC' || simulationMode)) {
          if (matchP > 0) matchedEvents.push({ order: ord, execPrice: matchP });
        }
      }
    }

    if (matchedEvents.length === 0) return;

    setAccount((prev) => {
      let cur = prev;
      for (const ev of matchedEvents) {
        const latestOrd = cur.orders.find((o) => o.id === ev.order.id);
        if (!latestOrd || latestOrd.status !== 'PENDING') continue;
        const res = applyMatchToState(cur, latestOrd, ev.execPrice, vnIndexVal);
        cur = res.nextState;
      }
      return cur;
    });

    for (const ev of matchedEvents) {
      pushToast(
        'success',
        `Khớp lệnh ${ev.order.side === 'BUY' ? 'MUA' : 'BÁN'} ${ev.order.symbol}`,
        `${ev.order.qty.toLocaleString('en-US')} CP @ ${formatPriceBoard(ev.execPrice)} (${formatVnd(ev.execPrice)})`
      );
    }
  }, [stocks, marketStatus.session, simulationMode, indices.VNINDEX?.value, account.orders, account.initialVnIndex, pushToast]);

  // Periodically record Equity Curve point (every 20 seconds when NAV or VN-INDEX moves, or right after trade)
  const lastEquityRecordRef = useRef(0);
  useEffect(() => {
    const vnIdx = indices.VNINDEX?.value;
    if (!vnIdx || !account.settings.hasCompletedOnboarding) return;
    const now = Date.now();
    if (now - lastEquityRecordRef.current < 20_000) return;

    const lastPt = account.equityHistory[account.equityHistory.length - 1];
    const navChanged = !lastPt || Math.abs(lastPt.nav - valuation.nav) >= 1000;
    const idxChanged = !lastPt || Math.abs(lastPt.vnIndex - vnIdx) >= 0.05;
    if (!navChanged && !idxChanged) return;

    lastEquityRecordRef.current = now;
    const baseVn = account.initialVnIndex || vnIdx;
    const navReturnPct =
      account.totalDeposited > 0
        ? Number((((valuation.nav - account.totalDeposited) / account.totalDeposited) * 100).toFixed(2))
        : 0;
    const vnIndexReturnPct =
      baseVn > 0 ? Number((((vnIdx - baseVn) / baseVn) * 100).toFixed(2)) : 0;

    setAccount((prev) => ({
      ...prev,
      initialVnIndex: prev.initialVnIndex || vnIdx,
      equityHistory: [
        ...prev.equityHistory.slice(-119),
        {
          timestamp: now,
          label: new Date(now).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
          nav: valuation.nav,
          navReturnPct,
          vnIndex: vnIdx,
          vnIndexReturnPct,
        },
      ],
    }));
  }, [valuation.nav, indices.VNINDEX?.value, account.equityHistory, account.initialVnIndex, account.totalDeposited, account.settings.hasCompletedOnboarding]);

  // Place Order with strict HOSE validation & realistic matching
  const placeOrder = useCallback(
    (params: {
      symbol: string;
      side: OrderSide;
      type: OrderType;
      price: number;
      qty: number;
      psychology: TradingPsychology;
    }): { ok: boolean; error?: string } => {
      const symbol = params.symbol.toUpperCase().trim();
      const quote = stocks[symbol];
      if (!quote) {
        const msg = `Không tìm thấy dữ liệu giá của mã ${symbol}.`;
        pushToast('error', 'Đặt lệnh thất bại', msg);
        return { ok: false, error: msg };
      }

      // 1. Validate Lot Size (multiples of 100 on HOSE)
      const lotCheck = validateHoseLot(params.qty);
      if (!lotCheck.valid) {
        pushToast('error', 'Sai khối lượng HOSE', lotCheck.message);
        return { ok: false, error: lotCheck.message };
      }

      // 2. Validate Price for LO
      const ask1 = quote.asks[0]?.price || 0;
      const bid1 = quote.bids[0]?.price || 0;
      const matchP = quote.matchPrice || quote.refPrice;

      let effectiveOrderPrice = params.price;
      if (params.type === 'LO') {
        const priceCheck = validateHoseOrderPrice(params.price, quote.ceiling, quote.floor);
        if (!priceCheck.valid) {
          pushToast('error', 'Sai giá đặt HOSE', priceCheck.message);
          return { ok: false, error: priceCheck.message };
        }
      } else if (params.type === 'MP') {
        if (params.side === 'BUY' && ask1 <= 0 && quote.matchPrice >= quote.ceiling) {
          const msg = `${symbol} đang dư mua trần (trắng bên bán), lệnh MP không thể khớp.`;
          pushToast('error', 'Lệnh MP bị từ chối', msg);
          return { ok: false, error: msg };
        }
        if (params.side === 'SELL' && bid1 <= 0 && quote.matchPrice <= quote.floor) {
          const msg = `${symbol} đang dư bán sàn (trắng bên mua), lệnh MP không thể khớp.`;
          pushToast('error', 'Lệnh MP bị từ chối', msg);
          return { ok: false, error: msg };
        }
        effectiveOrderPrice = params.side === 'BUY' ? (ask1 || quote.ceiling) : (bid1 || quote.floor);
      } else {
        // ATO / ATC
        effectiveOrderPrice = params.side === 'BUY' ? quote.ceiling : quote.floor;
      }

      // 3. Validate Buying Power or Available Shares
      let reservedCash = 0;
      if (params.side === 'BUY') {
        const reservePrice = params.type === 'LO' ? effectiveOrderPrice : quote.ceiling;
        reservedCash = Math.round(reservePrice * params.qty * (1 + account.settings.feeRate));
        if (reservedCash > account.cash) {
          const msg = `Sức mua không đủ! Cần ${formatVnd(reservedCash)}, hiện có ${formatVnd(account.cash)}.`;
          pushToast('error', 'Thiếu sức mua', msg);
          return { ok: false, error: msg };
        }
      } else {
        const breakdown = computeHoldingBreakdown(
          account.holdings[symbol],
          account.settings.tPlusEnabled,
          account.virtualDayOffset,
          account.orders,
          symbol
        );
        if (params.qty > breakdown.available) {
          const pendingShares = breakdown.t0 + breakdown.t1 + breakdown.t2;
          const msg =
            pendingShares > 0
              ? `KL khả dụng của ${symbol} là ${breakdown.available.toLocaleString('en-US')} CP (${pendingShares.toLocaleString(
                  'en-US'
                )} CP đang chờ về T+2.5).`
              : `Bạn chỉ có ${breakdown.available.toLocaleString('en-US')} CP ${symbol} khả dụng để bán.`;
          pushToast('error', 'Không đủ cổ phiếu khả dụng', msg);
          return { ok: false, error: msg };
        }
      }

      // 4. Determine immediate match vs Pending Order Book
      let immediateMatchPrice: number | null = null;
      const canExecuteNow = marketStatus.isTradingHours || simulationMode;

      if (canExecuteNow) {
        if (params.type === 'MP') {
          immediateMatchPrice = params.side === 'BUY' ? (ask1 || matchP) : (bid1 || matchP);
        } else if (params.type === 'ATO' || params.type === 'ATC') {
          if (simulationMode || marketStatus.session === params.type) {
            immediateMatchPrice = matchP;
          }
        } else if (params.type === 'LO') {
          if (params.side === 'BUY' && ask1 > 0 && effectiveOrderPrice >= ask1) {
            immediateMatchPrice = ask1;
          } else if (params.side === 'SELL' && bid1 > 0 && effectiveOrderPrice <= bid1) {
            immediateMatchPrice = bid1;
          }
        }
      }

      const newOrder: Order = {
        id: uid('ord'),
        symbol,
        side: params.side,
        type: params.type,
        price: params.type === 'LO' ? effectiveOrderPrice : matchP,
        qty: params.qty,
        matchedQty: 0,
        status: 'PENDING',
        createdAt: Date.now(),
        fee: 0,
        tax: 0,
        reservedCash,
        psychology: params.psychology,
        tradingDay: account.virtualDayOffset,
      };

      const vnIdx = indices.VNINDEX?.value || account.initialVnIndex || 1278.45;

      setAccount((prev) => {
        // Reserve cash first for BUY
        const withReserved: AccountState = {
          ...prev,
          cash: params.side === 'BUY' ? prev.cash - reservedCash : prev.cash,
          lockedCash: params.side === 'BUY' ? prev.lockedCash + reservedCash : prev.lockedCash,
          orders: [newOrder, ...prev.orders],
        };

        if (immediateMatchPrice !== null && immediateMatchPrice > 0) {
          const { nextState } = applyMatchToState(withReserved, newOrder, immediateMatchPrice, vnIdx);
          return nextState;
        }
        return withReserved;
      });

      if (immediateMatchPrice !== null && immediateMatchPrice > 0) {
        pushToast(
          'success',
          `Khớp ngay ${params.side === 'BUY' ? 'MUA' : 'BÁN'} ${symbol} (${params.type})`,
          `${params.qty.toLocaleString('en-US')} CP @ ${formatPriceBoard(immediateMatchPrice)} • Tâm lý: ${
            params.psychology.emotion
          }`
        );
      } else {
        pushToast(
          'info',
          `Đã gửi lệnh chờ khớp ${params.side === 'BUY' ? 'MUA' : 'BÁN'} ${symbol}`,
          !canExecuteNow
            ? `Thị trường đang ${marketStatus.label}. Bật "Mô phỏng ngoài giờ" để khớp lệnh ngay.`
            : `${params.qty.toLocaleString('en-US')} CP @ ${formatPriceBoard(effectiveOrderPrice)} (chờ thị trường chạm giá)`
        );
      }

      return { ok: true };
    },
    [stocks, account, marketStatus, simulationMode, indices.VNINDEX?.value, pushToast]
  );

  // Cancel Pending Order
  const cancelOrder = useCallback(
    (orderId: string) => {
      const target = account.orders.find((o) => o.id === orderId);
      if (!target || target.status !== 'PENDING') return;

      setAccount((prev) => ({
        ...prev,
        cash: prev.cash + target.reservedCash,
        lockedCash: Math.max(0, prev.lockedCash - target.reservedCash),
        orders: prev.orders.map((o) =>
          o.id === orderId ? { ...o, status: 'CANCELLED', reservedCash: 0 } : o
        ),
      }));

      pushToast('warning', `Đã hủy lệnh ${target.symbol}`, `${target.side === 'BUY' ? 'MUA' : 'BÁN'} ${target.qty.toLocaleString('en-US')} CP`);
    },
    [account.orders, pushToast]
  );

  // Modify Pending LO Order (Price & Qty)
  const modifyOrder = useCallback(
    (orderId: string, newPrice: number, newQty: number): { ok: boolean; error?: string } => {
      const target = account.orders.find((o) => o.id === orderId);
      if (!target || target.status !== 'PENDING') {
        return { ok: false, error: 'Lệnh không còn ở trạng thái chờ khớp.' };
      }
      const quote = stocks[target.symbol];
      if (!quote) return { ok: false, error: 'Không có dữ liệu mã CK.' };

      const lotCheck = validateHoseLot(newQty);
      if (!lotCheck.valid) {
        pushToast('error', 'Sửa lệnh thất bại', lotCheck.message);
        return { ok: false, error: lotCheck.message };
      }

      if (target.type === 'LO') {
        const priceCheck = validateHoseOrderPrice(newPrice, quote.ceiling, quote.floor);
        if (!priceCheck.valid) {
          pushToast('error', 'Sửa lệnh thất bại', priceCheck.message);
          return { ok: false, error: priceCheck.message };
        }
      }

      if (target.side === 'BUY') {
        const newReserve = Math.round(newPrice * newQty * (1 + account.settings.feeRate));
        const delta = newReserve - target.reservedCash;
        if (delta > account.cash) {
          const msg = `Không đủ sức mua để tăng giá trị lệnh (thiếu ${formatVnd(delta - account.cash)}).`;
          pushToast('error', 'Sửa lệnh thất bại', msg);
          return { ok: false, error: msg };
        }

        setAccount((prev) => ({
          ...prev,
          cash: prev.cash - delta,
          lockedCash: prev.lockedCash + delta,
          orders: prev.orders.map((o) =>
            o.id === orderId ? { ...o, price: newPrice, qty: newQty, reservedCash: newReserve } : o
          ),
        }));
      } else {
        const otherPending = account.orders.filter((o) => o.id !== orderId);
        const breakdown = computeHoldingBreakdown(
          account.holdings[target.symbol],
          account.settings.tPlusEnabled,
          account.virtualDayOffset,
          otherPending,
          target.symbol
        );
        if (newQty > breakdown.available) {
          const msg = `KL khả dụng tối đa chỉ còn ${breakdown.available.toLocaleString('en-US')} CP.`;
          pushToast('error', 'Sửa lệnh thất bại', msg);
          return { ok: false, error: msg };
        }

        setAccount((prev) => ({
          ...prev,
          orders: prev.orders.map((o) =>
            o.id === orderId ? { ...o, price: newPrice, qty: newQty } : o
          ),
        }));
      }

      pushToast(
        'info',
        `Đã sửa lệnh ${target.symbol}`,
        `Giá mới: ${formatPriceBoard(newPrice)} • KL: ${newQty.toLocaleString('en-US')} CP`
      );
      return { ok: true };
    },
    [account, stocks, pushToast]
  );

  // Account Management Actions
  const setupInitialCapital = useCallback(
    (capital: number, tPlusEnabled: boolean, feeRate: number) => {
      const vnIdx = indices.VNINDEX?.value || 1278.45;
      const fresh = createInitialAccountState(capital, vnIdx, true);
      fresh.settings.tPlusEnabled = tPlusEnabled;
      fresh.settings.feeRate = feeRate;
      setAccount(fresh);
      pushToast('success', 'Khởi tạo tài khoản thành công', `Vốn ảo ban đầu: ${formatVnd(capital)}`);
    },
    [indices.VNINDEX?.value, pushToast]
  );

  const depositVirtualCash = useCallback(
    (amount: number) => {
      if (!Number.isFinite(amount) || amount <= 0) return;
      setAccount((prev) => ({
        ...prev,
        cash: prev.cash + Math.round(amount),
        totalDeposited: prev.totalDeposited + Math.round(amount),
      }));
      pushToast('success', 'Nạp tiền ảo thành công', `+${formatVnd(amount)} vào sức mua`);
    },
    [pushToast]
  );

  const updateSettings = useCallback(
    (partial: Partial<AccountSettings>) => {
      setAccount((prev) => ({
        ...prev,
        settings: { ...prev.settings, ...partial },
      }));
      pushToast('info', 'Đã cập nhật cài đặt giao dịch');
    },
    [pushToast]
  );

  const resetAccount = useCallback(
    (newCapital?: number) => {
      const cap = newCapital ?? account.settings.initialCapital;
      const vnIdx = indices.VNINDEX?.value || 1278.45;
      const fresh = createInitialAccountState(cap, vnIdx, true);
      fresh.settings = { ...account.settings, initialCapital: cap, hasCompletedOnboarding: true };
      setAccount(fresh);
      pushToast('warning', 'Đã reset tài khoản về ban đầu', `Số dư mới: ${formatVnd(cap)}`);
    },
    [account.settings, indices.VNINDEX?.value, pushToast]
  );

  const advanceVirtualTradingDay = useCallback(() => {
    setAccount((prev) => ({
      ...prev,
      virtualDayOffset: prev.virtualDayOffset + 1,
    }));
    pushToast(
      'info',
      'Đã tua +1 ngày giao dịch (T+)',
      'Các lô cổ phiếu chờ về đã dịch chuyển T0 → T1 → T2 → Khả dụng.'
    );
  }, [pushToast]);

  const importAccountData = useCallback(
    (jsonText: string): { ok: boolean; error?: string } => {
      try {
        const parsed = JSON.parse(jsonText) as AccountState;
        if (
          !parsed ||
          typeof parsed.cash !== 'number' ||
          !parsed.settings ||
          typeof parsed.holdings !== 'object' ||
          !Array.isArray(parsed.orders)
        ) {
          throw new Error('Định dạng file sao lưu không hợp lệ.');
        }
        setAccount({
          ...parsed,
          settings: { ...parsed.settings, hasCompletedOnboarding: true },
        });
        pushToast('success', 'Khôi phục dữ liệu thành công', `Số dư tiền mặt: ${formatVnd(parsed.cash)}`);
        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Không thể đọc file sao lưu.';
        pushToast('error', 'Khôi phục thất bại', msg);
        return { ok: false, error: msg };
      }
    },
    [pushToast]
  );

  return {
    account,
    valuation,
    toasts,
    pushToast,
    dismissToast,
    placeOrder,
    cancelOrder,
    modifyOrder,
    setupInitialCapital,
    depositVirtualCash,
    updateSettings,
    resetAccount,
    advanceVirtualTradingDay,
    importAccountData,
  };
}
