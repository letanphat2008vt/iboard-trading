/**
 * HOSE (Ho Chi Minh City Stock Exchange) Trading Rules & Market Hours
 * Strict implementation of HOSE tick sizes, +/-7% price band, and ICT (GMT+7) sessions.
 */

export function getTickSize(priceVnd) {
  if (priceVnd < 10000) return 10;
  if (priceVnd < 50000) return 50;
  return 100;
}

export function roundToHoseTick(priceVnd, mode = 'nearest') {
  const step = getTickSize(priceVnd);
  if (mode === 'down') return Math.floor(priceVnd / step) * step;
  if (mode === 'up') return Math.ceil(priceVnd / step) * step;
  return Math.round(priceVnd / step) * step;
}

export function calcCeiling(refPrice) {
  if (!refPrice || refPrice <= 0) return 0;
  const raw = refPrice * 1.07;
  const step = getTickSize(raw);
  return Math.floor((raw + 1e-6) / step) * step;
}

export function calcFloor(refPrice) {
  if (!refPrice || refPrice <= 0) return 0;
  const raw = refPrice * 0.93;
  const step = getTickSize(raw);
  return Math.ceil((raw - 1e-6) / step) * step;
}

export function stepPrice(price, steps) {
  let p = Math.max(100, price);
  const dir = steps >= 0 ? 1 : -1;
  const count = Math.abs(steps);
  for (let i = 0; i < count; i++) {
    if (dir > 0) {
      const step = getTickSize(p);
      p += step;
    } else {
      // Handle boundary stepping downwards accurately
      const step = p <= 10000 ? 10 : p <= 50000 ? 50 : 100;
      p = Math.max(100, p - step);
    }
  }
  return p;
}

/**
 * Returns Vietnam (ICT, UTC+7) stock market status.
 * Trading hours Mon-Fri:
 * - 09:00 - 09:15: ATO
 * - 09:15 - 11:30: Continuous (LO/MP)
 * - 11:30 - 13:00: Lunch Break
 * - 13:00 - 14:30: Continuous (LO/MP)
 * - 14:30 - 14:45: ATC
 * - Otherwise: Closed
 */
export function getVietnamMarketStatus(nowDate = new Date()) {
  const vnString = nowDate.toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' });
  const vn = new Date(vnString);
  const day = vn.getDay(); // 0 = Sun, 6 = Sat
  const minutes = vn.getHours() * 60 + vn.getMinutes();

  const pad = (n) => String(n).padStart(2, '0');
  const timeStr = `${pad(vn.getHours())}:${pad(vn.getMinutes())}:${pad(vn.getSeconds())}`;
  const dateStr = `${vn.getFullYear()}-${pad(vn.getMonth() + 1)}-${pad(vn.getDate())}`;

  if (day === 0 || day === 6) {
    return {
      status: 'CLOSED',
      session: 'CLOSED',
      label: 'Đóng cửa (Cuối tuần)',
      isTradingHours: false,
      vnTime: timeStr,
      vnDate: dateStr,
    };
  }

  if (minutes < 9 * 60) {
    return {
      status: 'PRE_OPEN',
      session: 'PRE_OPEN',
      label: 'Chưa mở cửa',
      isTradingHours: false,
      vnTime: timeStr,
      vnDate: dateStr,
    };
  }
  if (minutes < 9 * 60 + 15) {
    return {
      status: 'TRADING',
      session: 'ATO',
      label: 'Đang giao dịch (ATO)',
      isTradingHours: true,
      vnTime: timeStr,
      vnDate: dateStr,
    };
  }
  if (minutes < 11 * 60 + 30) {
    return {
      status: 'TRADING',
      session: 'LO',
      label: 'Đang giao dịch',
      isTradingHours: true,
      vnTime: timeStr,
      vnDate: dateStr,
    };
  }
  if (minutes < 13 * 60) {
    return {
      status: 'LUNCH_BREAK',
      session: 'BREAK',
      label: 'Nghỉ trưa',
      isTradingHours: false,
      vnTime: timeStr,
      vnDate: dateStr,
    };
  }
  if (minutes < 14 * 60 + 30) {
    return {
      status: 'TRADING',
      session: 'LO',
      label: 'Đang giao dịch',
      isTradingHours: true,
      vnTime: timeStr,
      vnDate: dateStr,
    };
  }
  if (minutes < 14 * 60 + 45) {
    return {
      status: 'TRADING',
      session: 'ATC',
      label: 'Đang giao dịch (ATC)',
      isTradingHours: true,
      vnTime: timeStr,
      vnDate: dateStr,
    };
  }

  return {
    status: 'CLOSED',
    session: 'CLOSED',
    label: 'Đóng cửa',
    isTradingHours: false,
    vnTime: timeStr,
    vnDate: dateStr,
  };
}
