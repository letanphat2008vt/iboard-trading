/**
 * HOSE (Ho Chi Minh Stock Exchange) Market Rules, Colors, & Number Formatting
 */

export const VN_COLORS = {
  ceil: '#d946ef',
  floor: '#06b6d4',
  ref: '#facc15',
  up: '#22c55e',
  down: '#ef4444',
  muted: '#8896ab',
} as const;

export function getTickSize(priceVnd: number): number {
  if (priceVnd < 10000) return 10;
  if (priceVnd < 50000) return 50;
  return 100;
}

export function stepHosePrice(priceVnd: number, steps: number): number {
  let p = Math.max(100, Math.round(priceVnd));
  const dir = steps >= 0 ? 1 : -1;
  const count = Math.abs(steps);
  for (let i = 0; i < count; i++) {
    if (dir > 0) {
      p += getTickSize(p);
    } else {
      const step = p <= 10000 ? 10 : p <= 50000 ? 50 : 100;
      p = Math.max(100, p - step);
    }
  }
  return p;
}

export function roundToHoseTick(priceVnd: number): number {
  const step = getTickSize(priceVnd);
  return Math.round(priceVnd / step) * step;
}

export function calcCeiling(refPrice: number): number {
  if (refPrice <= 0) return 0;
  const raw = refPrice * 1.07;
  const step = getTickSize(raw);
  return Math.floor((raw + 1e-6) / step) * step;
}

export function calcFloor(refPrice: number): number {
  if (refPrice <= 0) return 0;
  const raw = refPrice * 0.93;
  const step = getTickSize(raw);
  return Math.ceil((raw - 1e-6) / step) * step;
}

export function validateHoseOrderPrice(
  priceVnd: number,
  ceiling: number,
  floor: number
): { valid: boolean; message?: string } {
  if (!Number.isFinite(priceVnd) || priceVnd <= 0) {
    return { valid: false, message: 'Giá đặt không hợp lệ.' };
  }
  if (priceVnd > ceiling) {
    return {
      valid: false,
      message: `Giá đặt vượt giá Trần (${formatPriceBoard(ceiling)} / ${formatVnd(ceiling)}).`,
    };
  }
  if (priceVnd < floor) {
    return {
      valid: false,
      message: `Giá đặt thấp hơn giá Sàn (${formatPriceBoard(floor)} / ${formatVnd(floor)}).`,
    };
  }
  const tick = getTickSize(priceVnd);
  if (Math.round(priceVnd) % tick !== 0) {
    return {
      valid: false,
      message: `Sai bước giá HOSE! Vùng giá này yêu cầu bội số của ${tick}đ.`,
    };
  }
  return { valid: true };
}

export function validateHoseLot(qty: number): { valid: boolean; message?: string } {
  if (!Number.isFinite(qty) || qty <= 0) {
    return { valid: false, message: 'Khối lượng phải lớn hơn 0.' };
  }
  if (qty % 100 !== 0) {
    return { valid: false, message: 'Sàn HOSE yêu cầu lô chẵn là bội số của 100 cổ phiếu.' };
  }
  return { valid: true };
}

export type PriceTone = 'ceil' | 'floor' | 'ref' | 'up' | 'down' | 'none';

export function getPriceTone(price: number, ref: number, ceil: number, floor: number): PriceTone {
  if (!price || price <= 0) return 'none';
  if (ceil > 0 && price >= ceil) return 'ceil';
  if (floor > 0 && price <= floor) return 'floor';
  if (price > ref) return 'up';
  if (price < ref) return 'down';
  return 'ref';
}

export function getPriceColorClass(price: number, ref: number, ceil: number, floor: number): string {
  const tone = getPriceTone(price, ref, ceil, floor);
  switch (tone) {
    case 'ceil':
      return 'text-[#d946ef]';
    case 'floor':
      return 'text-[#06b6d4]';
    case 'up':
      return 'text-[#22c55e]';
    case 'down':
      return 'text-[#ef4444]';
    case 'ref':
      return 'text-[#facc15]';
    default:
      return 'text-slate-500';
  }
}

export function getPriceHex(price: number, ref: number, ceil: number, floor: number): string {
  const tone = getPriceTone(price, ref, ceil, floor);
  if (tone === 'none') return '#64748b';
  return VN_COLORS[tone];
}

export function getChangeColorClass(change: number): string {
  if (change > 0) return 'text-[#22c55e]';
  if (change < 0) return 'text-[#ef4444]';
  return 'text-[#facc15]';
}

/**
 * SSI iBoard displays prices in thousands of VND (e.g., 92,500 -> "92.50", 10,750 -> "10.75").
 */
export function formatPriceBoard(priceVnd: number): string {
  if (!priceVnd || priceVnd <= 0) return '';
  return (priceVnd / 1000).toFixed(2);
}

export function formatChangeBoard(changeVnd: number): string {
  if (changeVnd === 0) return '0.00';
  const sign = changeVnd > 0 ? '+' : '';
  return `${sign}${(changeVnd / 1000).toFixed(2)}`;
}

export function formatPercent(pct: number): string {
  if (!Number.isFinite(pct) || pct === 0) return '0.00%';
  const sign = pct > 0 ? '+' : '';
  return `${sign}${pct.toFixed(2)}%`;
}

export function formatVolBoard(vol: number): string {
  if (!vol || vol <= 0) return '';
  return Math.round(vol).toLocaleString('en-US');
}

export function formatVnd(amount: number, showSign = false): string {
  if (!Number.isFinite(amount)) return '0 đ';
  const rounded = Math.round(amount);
  const sign = showSign && rounded > 0 ? '+' : '';
  return `${sign}${rounded.toLocaleString('en-US')} đ`;
}

export function formatBillionVnd(valueVnd: number): string {
  if (!valueVnd || valueVnd <= 0) return '0 tỷ';
  const bil = valueVnd / 1_000_000_000;
  return `${bil.toLocaleString('en-US', { maximumFractionDigits: 1 })} tỷ`;
}

export function formatCompactVol(vol: number): string {
  if (!vol) return '0';
  if (vol >= 1_000_000) return `${(vol / 1_000_000).toFixed(2)}M`;
  if (vol >= 1_000) return `${(vol / 1_000).toFixed(1)}K`;
  return String(vol);
}

export function formatTimeVN(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export function formatDateTimeVN(timestamp: number): string {
  return new Date(timestamp).toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export function getTodayVnDateString(): string {
  const vn = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' }));
  const y = vn.getFullYear();
  const m = String(vn.getMonth() + 1).padStart(2, '0');
  const d = String(vn.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isVnAfternoonSession(): boolean {
  const vn = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' }));
  return vn.getHours() >= 13;
}

/**
 * Count business days between two YYYY-MM-DD strings.
 */
export function countBusinessDaysBetween(startDateStr: string, endDateStr: string): number {
  if (startDateStr >= endDateStr) return 0;
  const start = new Date(`${startDateStr}T00:00:00Z`);
  const end = new Date(`${endDateStr}T00:00:00Z`);
  let count = 0;
  const cur = new Date(start);
  while (cur < end) {
    cur.setUTCDate(cur.getUTCDate() + 1);
    const day = cur.getUTCDay();
    if (day !== 0 && day !== 6) count++;
  }
  return count;
}
