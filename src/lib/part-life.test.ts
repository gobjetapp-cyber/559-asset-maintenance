import { describe, expect, it } from "vitest";
import { averageLife, hoursAt, lifeInfo, planReplacement, suggestPurchase } from "./part-life";

const d = (s: string) => new Date(s);

describe("giờ chạy tại một thời điểm", () => {
  const r = [{ at: d("2026-01-01"), hours: 100 }, { at: d("2026-03-01"), hours: 900 }, { at: d("2026-02-01"), hours: 500 }];
  it("lấy lần ghi gần nhất trước thời điểm đó", () => {
    expect(hoursAt(r, d("2026-02-15"))).toBe(500);
    expect(hoursAt(r, d("2026-03-01"))).toBe(900);
  });
  it("chưa có lần ghi nào thì không biết", () => expect(hoursAt(r, d("2025-12-31"))).toBeNull());
});

describe("thời gian sử dụng", () => {
  const base = { installedAt: d("2026-01-01T03:00:00Z"), installHours: 1000, expectedLifeDays: 100, expectedLifeHours: 2000 };
  it("đã tháo: tính đến ngày tháo", () => {
    const x = lifeInfo({ ...base, removedAt: d("2026-03-02T03:00:00Z"), endHours: 1500 });
    expect(x.days).toBe(60);
    expect(x.hours).toBe(500);
    expect(x.pct).toBe(60);
    expect(x.state).toBe("OK");
  });
  it("đang lắp: lấy mức cao hơn giữa ngày và giờ", () => {
    const x = lifeInfo({ ...base, removedAt: null, endHours: 2700 }, d("2026-02-10T03:00:00Z"));
    expect(x.days).toBe(40);
    expect(x.pct).toBe(85);
    expect(x.state).toBe("SOON");
    expect(x.hoursLeft).toBe(300);
  });
  it("quá tuổi thọ", () => {
    expect(lifeInfo({ ...base, removedAt: null, endHours: 1000 }, d("2026-05-01T03:00:00Z")).state).toBe("OVER");
  });
  it("chưa khai tuổi thọ thì không xếp mức", () => {
    const x = lifeInfo({ ...base, expectedLifeDays: null, expectedLifeHours: null, removedAt: null, endHours: null }, d("2026-01-11T03:00:00Z"));
    expect(x).toMatchObject({ days: 10, hours: null, pct: null, state: null });
  });
});

describe("thay linh kiện cũ nhất trước", () => {
  const open = [
    { id: 2, quantity: 2, installedAt: d("2026-02-01") },
    { id: 1, quantity: 1, installedAt: d("2026-01-01") },
    { id: 3, quantity: 4, installedAt: d("2026-03-01") },
  ];
  it("thay đúng số lượng, tách lần lắp khi chỉ thay một phần", () => {
    expect(planReplacement(open, 2)).toEqual([{ id: 1, take: 1, whole: true }, { id: 2, take: 1, whole: false }]);
  });
  it("lắp nhiều hơn số đang lắp thì tháo hết cái cũ", () => {
    expect(planReplacement(open, 10).map((s) => s.id)).toEqual([1, 2, 3]);
  });
  it("chưa có cái nào đang lắp", () => expect(planReplacement([], 3)).toEqual([]));
});

describe("đề xuất mua", () => {
  it("dưới mức tối thiểu: mua lên gấp đôi mức tối thiểu", () => expect(suggestPurchase({ onHand: 2, minQuantity: 5, dueQty: 0 })).toBe(8));
  it("đủ hàng thì không mua", () => expect(suggestPurchase({ onHand: 10, minQuantity: 5, dueQty: 2 })).toBe(0));
  it("tồn đủ tối thiểu nhưng không đủ cho số sắp thay", () => expect(suggestPurchase({ onHand: 6, minQuantity: 5, dueQty: 4 })).toBe(8));
  it("không đặt tối thiểu, có máy sắp thay", () => expect(suggestPurchase({ onHand: 1, minQuantity: 0, dueQty: 2 })).toBe(1));
  it("không đặt tối thiểu, không có gì sắp thay", () => expect(suggestPurchase({ onHand: 0, minQuantity: 0, dueQty: 0 })).toBe(0));
});

describe("tuổi thọ trung bình", () => {
  it("bỏ qua lần không có giờ chạy khi tính giờ", () => {
    expect(averageLife([{ days: 100, hours: 2000 }, { days: 50, hours: null }])).toEqual({ days: 75, hours: 2000, count: 2 });
  });
});
