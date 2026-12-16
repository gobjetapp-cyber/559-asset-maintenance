// Tính lịch bảo trì tiếp theo. Hàm thuần (không đụng database) để dễ kiểm thử.
import type { FrequencyKey } from "./labels";

/** Ngày (không giờ) theo giờ Việt Nam, lưu dạng UTC 00:00 để khớp cột DATE */
export function dayOnly(d: Date = new Date()) {
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
}

export function addDays(d: Date, n: number) {
  const r = new Date(d);
  r.setUTCDate(r.getUTCDate() + n);
  return r;
}

export function addMonths(d: Date, n: number) {
  const r = new Date(d);
  const day = r.getUTCDate();
  r.setUTCDate(1);
  r.setUTCMonth(r.getUTCMonth() + n);
  // 31/1 + 1 tháng → 28/2 (không nhảy sang tháng 3)
  const lastDay = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + 1, 0)).getUTCDate();
  r.setUTCDate(Math.min(day, lastDay));
  return r;
}

export const isMeterBased = (f: FrequencyKey) => f === "RUNNING_HOURS" || f === "CYCLES";

/** Ngày đến hạn tiếp theo cho chu kỳ theo lịch */
export function nextCalendarDue(freq: FrequencyKey, interval: number, from: Date) {
  const n = Math.max(1, interval);
  switch (freq) {
    case "DAILY":
      return addDays(from, n);
    case "WEEKLY":
      return addDays(from, 7 * n);
    case "MONTHLY":
      return addMonths(from, n);
    case "QUARTERLY":
      return addMonths(from, 3 * n);
    case "SEMIANNUAL":
      return addMonths(from, 6 * n);
    case "YEARLY":
      return addMonths(from, 12 * n);
    default:
      throw new Error("Chu kỳ theo giờ chạy / số mẻ phải dùng nextMeterDue");
  }
}

/**
 * Chu kỳ theo giờ chạy / số mẻ: mốc đến hạn = mốc lần trước + khoảng.
 * Ngày dự kiến = hôm nay + (phần còn lại ÷ mức dùng mỗi ngày).
 */
export function nextMeterDue(opts: {
  lastMeter: number;
  interval: number;
  currentMeter: number;
  perDay: number; // giờ chạy/ngày hoặc số mẻ/ngày
  today: Date;
}) {
  const dueMeter = opts.lastMeter + Math.max(1, opts.interval);
  const remaining = Math.max(0, dueMeter - opts.currentMeter);
  const days = opts.perDay > 0 ? Math.ceil(remaining / opts.perDay) : 30;
  return { dueMeter, dueDate: addDays(opts.today, days) };
}

/** Phân loại tình trạng hạn của một việc bảo trì */
export function dueState(dueDate: Date, today: Date, remindDays: number): "overdue" | "due_soon" | "ok" {
  if (dueDate.getTime() < today.getTime()) return "overdue";
  if (dueDate.getTime() <= addDays(today, remindDays).getTime()) return "due_soon";
  return "ok";
}

export function cycleText(freq: FrequencyKey, interval: number) {
  const n = Math.max(1, interval);
  switch (freq) {
    case "DAILY":
      return n === 1 ? "Hằng ngày" : `${n} ngày/lần`;
    case "WEEKLY":
      return n === 1 ? "Hằng tuần" : `${n} tuần/lần`;
    case "MONTHLY":
      return n === 1 ? "Hằng tháng" : `${n} tháng/lần`;
    case "QUARTERLY":
      return n === 1 ? "Hằng quý" : `${n} quý/lần`;
    case "SEMIANNUAL":
      return n === 1 ? "6 tháng/lần" : `${6 * n} tháng/lần`;
    case "YEARLY":
      return n === 1 ? "Hằng năm" : `${n} năm/lần`;
    case "RUNNING_HOURS":
      return `${n.toLocaleString("vi-VN")} giờ chạy/lần`;
    case "CYCLES":
      return `${n.toLocaleString("vi-VN")} mẻ/lần`;
  }
}
