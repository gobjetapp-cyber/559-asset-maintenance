import { describe, expect, it } from "vitest";
import { computeKpi, periodDays, pmCompliance, wallToWorkingHours } from "./kpi";

describe("computeKpi", () => {
  it("tính MTBF, MTTR, tỷ lệ sẵn sàng", () => {
    const r = computeKpi({ plannedHours: 480, downtimeHours: 24, failures: 3, repairMinutes: 360, repairsDone: 3 });
    expect(r.runHours).toBe(456);
    expect(r.mtbf).toBe(152);
    expect(r.mttr).toBe(2);
    expect(r.availability).toBe(0.95);
  });

  it("không hỏng thì MTBF, MTTR để trống và sẵn sàng 100%", () => {
    const r = computeKpi({ plannedHours: 100, downtimeHours: 0, failures: 0, repairMinutes: 0, repairsDone: 0 });
    expect(r.mtbf).toBeNull();
    expect(r.mttr).toBeNull();
    expect(r.availability).toBe(1);
  });

  it("thời gian dừng không vượt quá giờ kế hoạch", () => {
    const r = computeKpi({ plannedHours: 10, downtimeHours: 50, failures: 1, repairMinutes: 60, repairsDone: 1 });
    expect(r.availability).toBe(0);
    expect(r.mtbf).toBe(0);
  });

  it("không có giờ kế hoạch thì không tính sẵn sàng", () => {
    expect(computeKpi({ plannedHours: 0, downtimeHours: 0, failures: 0, repairMinutes: 0, repairsDone: 0 }).availability).toBeNull();
  });
});

describe("các hàm phụ", () => {
  it("quy thời gian dừng về giờ làm việc", () => {
    expect(wallToWorkingHours(24 * 60, 16)).toBe(16);
    expect(wallToWorkingHours(-5, 16)).toBe(0);
  });

  it("tỷ lệ tuân thủ", () => {
    expect(pmCompliance(4, 3)).toBe(0.75);
    expect(pmCompliance(0, 0)).toBeNull();
  });

  it("số ngày trong kỳ cắt ở hôm nay", () => {
    const d = (s: string) => new Date(s + "T00:00:00Z");
    expect(periodDays(d("2026-12-01"), d("2026-12-31"), d("2026-12-16"))).toBe(16);
    expect(periodDays(d("2026-11-01"), d("2026-11-30"), d("2026-12-16"))).toBe(30);
    expect(periodDays(d("2027-01-01"), d("2027-01-31"), d("2026-12-16"))).toBe(0);
  });
});
