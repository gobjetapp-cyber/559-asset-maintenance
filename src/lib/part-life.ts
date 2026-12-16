// Tính thời gian sử dụng của linh kiện lắp vào máy và đề xuất mua vật tư.
// Toàn bộ là hàm thuần (không đụng cơ sở dữ liệu) để dễ kiểm thử.

const DAY = 86_400_000;

/** Ngưỡng báo "sắp đến hạn thay": đã dùng từ 80% tuổi thọ dự kiến */
export const DUE_RATIO = 0.8;

export type LifeState = "OK" | "SOON" | "OVER";

export type MeterPoint = { at: Date; hours: number };

/** Số giờ chạy của máy tại thời điểm t: lấy lần ghi đồng hồ gần nhất trước hoặc đúng lúc đó */
export function hoursAt(readings: MeterPoint[], t: Date): number | null {
  let best: MeterPoint | null = null;
  for (const r of readings) {
    if (r.at.getTime() <= t.getTime() && (!best || r.at.getTime() >= best.at.getTime())) best = r;
  }
  return best ? best.hours : null;
}

export type LifeInput = {
  installedAt: Date;
  removedAt: Date | null;
  installHours: number | null;
  /** Giờ chạy lúc tháo (nếu đã tháo) hoặc giờ chạy mới nhất (nếu đang lắp) */
  endHours: number | null;
  expectedLifeDays: number | null;
  expectedLifeHours: number | null;
};

export type LifeInfo = {
  /** Số ngày đã dùng (đến lúc tháo, hoặc đến hôm nay) */
  days: number;
  /** Số giờ chạy đã dùng, null khi máy chưa ghi đồng hồ */
  hours: number | null;
  /** Phần trăm tuổi thọ đã dùng (lấy mức cao hơn giữa ngày và giờ), null khi chưa khai tuổi thọ */
  pct: number | null;
  state: LifeState | null;
  /** Số ngày còn lại theo tuổi thọ ngày (âm = đã quá) */
  daysLeft: number | null;
  hoursLeft: number | null;
};

export function lifeInfo(p: LifeInput, now = new Date()): LifeInfo {
  const end = p.removedAt ?? now;
  const days = Math.max(0, Math.floor((end.getTime() - p.installedAt.getTime()) / DAY));
  const hours = p.installHours != null && p.endHours != null ? Math.max(0, round1(p.endHours - p.installHours)) : null;
  const ratios: number[] = [];
  if (p.expectedLifeDays && p.expectedLifeDays > 0) ratios.push(days / p.expectedLifeDays);
  if (p.expectedLifeHours && p.expectedLifeHours > 0 && hours != null) ratios.push(hours / p.expectedLifeHours);
  const ratio = ratios.length ? Math.max(...ratios) : null;
  const state: LifeState | null = ratio == null ? null : ratio >= 1 ? "OVER" : ratio >= DUE_RATIO ? "SOON" : "OK";
  return {
    days,
    hours,
    pct: ratio == null ? null : Math.round(ratio * 100),
    state,
    daysLeft: p.expectedLifeDays ? p.expectedLifeDays - days : null,
    hoursLeft: p.expectedLifeHours && hours != null ? round1(p.expectedLifeHours - hours) : null,
  };
}

export type OpenInstall = { id: number; quantity: number; installedAt: Date };
export type ReplaceStep = { id: number; take: number; whole: boolean };

/**
 * Lắp mới `qty` cái thì tháo ra những cái cũ nhất đang lắp, đủ đúng số lượng đó.
 * Một lần lắp nhiều cái mà chỉ thay một phần thì tách ra (whole = false).
 */
export function planReplacement(open: OpenInstall[], qty: number): ReplaceStep[] {
  const steps: ReplaceStep[] = [];
  let left = qty;
  const sorted = [...open].sort((a, b) => a.installedAt.getTime() - b.installedAt.getTime() || a.id - b.id);
  for (const o of sorted) {
    if (left <= 0) break;
    const take = Math.min(o.quantity, left);
    steps.push({ id: o.id, take, whole: take >= o.quantity });
    left = round2(left - take);
  }
  return steps;
}

/**
 * Số lượng nên mua thêm.
 * Cần giữ trong kho = mức tối thiểu + số cái trên máy sắp đến hạn thay.
 * Khi tồn không đủ mức đó thì mua đủ lên gấp đôi mức tối thiểu cộng số sắp thay.
 */
export function suggestPurchase(p: { onHand: number; minQuantity: number; dueQty: number }): number {
  const enough = p.onHand > p.minQuantity && p.onHand >= p.minQuantity + p.dueQty;
  if (enough) return 0;
  return Math.max(0, round2(p.minQuantity * 2 + p.dueQty - p.onHand));
}

/** Tuổi thọ trung bình của các lần đã thay (ngày, giờ) */
export function averageLife(done: { days: number; hours: number | null }[]) {
  if (!done.length) return { days: null as number | null, hours: null as number | null, count: 0 };
  const hrs = done.filter((d) => d.hours != null).map((d) => d.hours as number);
  return {
    days: Math.round(done.reduce((s, d) => s + d.days, 0) / done.length),
    hours: hrs.length ? Math.round(hrs.reduce((s, h) => s + h, 0) / hrs.length) : null,
    count: done.length,
  };
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const round2 = (n: number) => Math.round(n * 100) / 100;
