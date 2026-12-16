import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("./backup", () => ({}));
vi.mock("./settings", () => ({}));
import { backupDue } from "./backup-scheduler";

const d = (s: string) => new Date(s);
describe("backupDue", () => {
  it("chưa sao lưu lần nào thì sao lưu ngay", () => expect(backupDue(d("2026-12-16T10:00:00"), null, 2)).toBe(true));
  it("đã sao lưu sau 2h sáng nay thì thôi", () => expect(backupDue(d("2026-12-16T10:00:00"), d("2026-12-16T02:05:00"), 2)).toBe(false));
  it("qua 2h mà bản gần nhất từ hôm qua thì sao lưu", () => expect(backupDue(d("2026-12-16T02:10:00"), d("2026-12-15T02:05:00"), 2)).toBe(true));
  it("chưa tới 2h thì chờ", () => expect(backupDue(d("2026-12-16T01:30:00"), d("2026-12-15T02:05:00"), 2)).toBe(false));
  it("máy tắt cả đêm, sáng bật lên thì sao lưu bù", () => expect(backupDue(d("2026-12-16T07:30:00"), d("2026-12-14T16:00:00"), 2)).toBe(true));
});
