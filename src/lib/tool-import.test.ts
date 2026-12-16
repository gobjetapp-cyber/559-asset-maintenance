import { describe, expect, it } from "vitest";
import { textToGrids } from "./fixed-asset-import";
import { parseToolGrids, toolStatusFor, usedByName } from "./tool-import";

// Dữ liệu giả, cùng dạng với biên bản kiểm kê CCDC của xưởng
const T = "\t";
const row = (...c: (string | number)[]) => c.join(T);
const SAMPLE = [
  "## Sheet: KK CCDC 2025",
  "",
  row("", "BIÊN BẢN KIỂM KÊ CÔNG CỤ DỤNG CỤ"),
  row("MÃ", "STT", "TÊN HÀNG", "", "NGÀY ĐƯA VÀO SỬ DỤNG", "ĐVT", "TỔNG", "", "VỊ TRÍ", "BỘ PHẬN SỬ DỤNG", "TÌNH TRẠNG", "HÌNH ẢNH"),
  row("", "", "", "", "", "", "SỐ LƯỢNG", "THÀNH TIỀN"),
  row("", "A", "VĂN PHÒNG", "", "", "", 3, 3000000),
  row("", 1, "Ghế xoay thử", "24218", "2018-04-24", "cái", 1, 1000000, "Phòng A", "VP"),
  row("", 2, "Laptop thử", "24218", "2019-03-01", "cái", 1, 2000000, "Phòng B", "VP", "", "", "", "", "", "giữ tạm"),
  row("", 3, "Điều hòa thử", "", "T9.2022", "cái", 1, "", "Phòng B", "vp"),
  row("", "G", "KỸ THUẬT", "", "", "", 99, 1),
  row("DCK", 4, "Máy khoan thử", "24218", "2015-01-01", "cái", 2, 500000, "kho", "kĩ thuật", "còn trong kho nhưng không dùng"),
  row("", 5, "KHO", "", "", "", 6, 2800000),
  row("DCK", 6, "Xe đẩy thử", "24228", "2016-08-10", "chiếc", 4, 2000000, "", "Xưởng"),
  row("DCK", 7, "Bơm thử", "24218", "2020-01-01", "cái", 1, 500000, "lò hơi", "kỹ thuật", "thay bơm cũ bị hư hỏng"),
  row("DCK", 8, "Quạt thử", "24218", "2018-08-31", "cái", 1, 300000, "xếp khăn", "X1", "bị hỏng ko chạy"),
  row("", "", "TỔNG CỘNG", "", "", "", 1, 1),
  "## Sheet: ds CCDC hư hỏng 2025",
  row("", "DANH SÁCH CCDC HƯ HỎNG"),
  row("stt", "Tên ccdc", "NGÀY ĐƯA VÀO SỬ DỤNG", "ĐVT", "TỔNG", "", "VỊ TRÍ", "BỘ PHẬN SỬ DỤNG", "TÌNH TRẠNG"),
  row("", "", "", "", "SỐ LƯỢNG", "THÀNH TIỀN"),
  row(1, "Xe đẩy thử", "2016-08-10", "chiếc", 3, 1500000, "", "Xưởng", "đã có bb thanh lý"),
  row(2, "Ghế xoay thử", "2018-04-24", "cái", 1, 1000000, "Phòng A", "VP", "còn xác"),
  row(3, "Bếp thử", "2019-01-31", "cái", 1, 1500000, "", "Nhà ăn"),
  row("", "TỔNG CỘNG", "", "", 5, 4000000),
  "## Sheet: giảm tscđ",
  row("STT", "Mã TSCĐ", "Tên TSCĐ"),
].join("\n");

describe("đọc biên bản kiểm kê CCDC", () => {
  const p = parseToolGrids(textToGrids(SAMPLE));
  const by = (name: string) => p.rows.find((r) => r.name === name)!;

  it("chỉ đọc sheet CCDC, bỏ dòng khu vực và dòng tổng", () => {
    expect(p.sheets).toEqual(["KK CCDC 2025", "ds CCDC hư hỏng 2025"]);
    expect(p.rows.map((r) => r.name)).toEqual(["Ghế xoay thử", "Laptop thử", "Điều hòa thử", "Máy khoan thử", "Xe đẩy thử", "Bơm thử", "Quạt thử", "Bếp thử"]);
  });

  it("ghi khu vực và khu con", () => {
    expect(by("Ghế xoay thử").section).toBe("Văn phòng");
    expect(by("Máy khoan thử").section).toBe("Kỹ thuật");
    expect(by("Xe đẩy thử").section).toBe("Kỹ thuật › Kho");
  });

  it("đọc số lượng, giá trị, ngày, bộ phận", () => {
    const x = by("Xe đẩy thử");
    expect([x.quantity, x.value, x.date, x.unit, x.usedBy, x.groupCode]).toEqual([4, 2000000, "2016-08-10", "chiếc", "Xưởng (dùng chung)", "DCK"]);
    const d = by("Điều hòa thử");
    expect(d.date).toBeNull();
    expect(d.dateText).toBe("T9.2022");
    expect(d.flags.join()).toMatch(/thành tiền/);
  });

  it("đọc tình trạng", () => {
    expect(by("Máy khoan thử").status).toBe("UNUSED");
    expect(by("Bơm thử").status).toBe("IN_USE");
    expect(by("Quạt thử").status).toBe("DAMAGED");
    expect(by("Laptop thử").flags.join()).toMatch(/mượn|chưa kiểm/);
  });

  it("ghép danh sách hư hỏng vào biên bản", () => {
    expect(p.matched).toBe(2);
    expect(by("Ghế xoay thử").status).toBe("DAMAGED");
    const x = by("Xe đẩy thử");
    expect(x.status).toBe("IN_USE");
    expect(x.damagedQty).toBe(3);
    expect(x.flags.join()).toMatch(/3\/4/);
    const b = by("Bếp thử");
    expect(b.status).toBe("DAMAGED");
    expect(b.section).toBe("Chỉ có trong danh sách hư hỏng");
    expect(p.onlyDamaged).toBe(1);
  });

  it("so tổng trên sổ với cộng từng dòng", () => {
    expect(p.mismatched.map((m) => m.section)).toEqual(["Kỹ thuật"]);
    expect(p.totals.find((t) => t.section === "Văn phòng")).toMatchObject({ bookQty: 3, qty: 3, value: 3000000 });
  });

  it("khóa nhập lại không trùng", () => {
    const keys = p.rows.map((r) => r.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("chuẩn hóa", () => {
  it("bộ phận", () => {
    expect(["VP", "x1", "Xưởng 2", "nhà ăn", "P. họp", "Kĩ thuật", "Lạ"].map(usedByName)).toEqual(["Văn phòng", "Xưởng 1", "Xưởng 2", "Nhà ăn", "Phòng họp", "Kỹ thuật", "Lạ"]);
  });
  it("tình trạng", () => {
    expect(toolStatusFor("đã có bb thanh lý", null).status).toBe("DISPOSED");
    expect(toolStatusFor("hư hỏng, vẫn còn xác", null).status).toBe("DAMAGED");
    expect(toolStatusFor("vẫn cìn dùng được", null).status).toBe("IN_USE");
    const p = toolStatusFor("3 đèn đã hỏng, còn 3 đèn", null);
    expect(p.status).toBe("IN_USE");
    expect(p.flags.length).toBe(1);
  });
});
