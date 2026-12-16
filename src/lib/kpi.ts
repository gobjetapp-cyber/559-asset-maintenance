// Công thức KPI bảo trì. Hàm thuần (không đụng database) để dễ kiểm thử.

export type KpiInput = {
  /** Số giờ máy cần chạy trong kỳ (số ngày × giờ chạy/ngày) */
  plannedHours: number;
  /** Thời gian dừng máy do hỏng, đã quy về giờ làm việc */
  downtimeHours: number;
  /** Số lần hỏng trong kỳ */
  failures: number;
  /** Tổng phút sửa của các phiếu đã xong trong kỳ */
  repairMinutes: number;
  /** Số phiếu sửa đã xong trong kỳ */
  repairsDone: number;
};

export type KpiResult = {
  /** Thời gian chạy trung bình giữa 2 lần hỏng (giờ). null = không hỏng lần nào */
  mtbf: number | null;
  /** Thời gian sửa trung bình (giờ). null = chưa có phiếu xong */
  mttr: number | null;
  /** Tỷ lệ sẵn sàng (0–1). null = không có giờ chạy kế hoạch */
  availability: number | null;
  runHours: number;
};

const round = (v: number, d = 1) => Math.round(v * 10 ** d) / 10 ** d;

export function computeKpi(i: KpiInput): KpiResult {
  const planned = Math.max(0, i.plannedHours);
  const down = Math.min(planned, Math.max(0, i.downtimeHours));
  const run = planned - down;
  return {
    mtbf: i.failures > 0 ? round(run / i.failures) : null,
    mttr: i.repairsDone > 0 ? round(i.repairMinutes / 60 / i.repairsDone, 2) : null,
    availability: planned > 0 ? round(run / planned, 4) : null,
    runHours: round(run),
  };
}

/** Thời gian dừng tính theo đồng hồ (cả đêm) → quy về giờ làm việc theo số giờ chạy/ngày */
export function wallToWorkingHours(wallMinutes: number, hoursPerDay: number) {
  const h = Math.min(24, Math.max(0, hoursPerDay));
  return (Math.max(0, wallMinutes) / 60) * (h / 24);
}

/** Tỷ lệ tuân thủ bảo trì định kỳ = số việc làm đúng hạn / số việc đến hạn. null = không có việc đến hạn */
export function pmCompliance(due: number, onTime: number) {
  return due > 0 ? round(onTime / due, 4) : null;
}

/** Số ngày trong kỳ (tính cả 2 đầu), kỳ chưa tới thì cắt ở hôm nay */
export function periodDays(from: Date, to: Date, today: Date) {
  const end = to.getTime() > today.getTime() ? today : to;
  const days = Math.floor((end.getTime() - from.getTime()) / 86_400_000) + 1;
  return Math.max(0, days);
}
