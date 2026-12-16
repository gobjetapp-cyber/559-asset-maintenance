import { describe, expect, it } from "vitest";
import { categoryFor, deptFor, locationName, makerModel, parseFixedAssetGrids, statusFor, workbookToGrids } from "./fixed-asset-import";

// Dữ liệu giả lập (không phải số liệu thật của xưởng)
const header = ["Stt", "Mã TSCĐ / Asset code", "Tên TSCĐ/ Asset name", "Seri No", "Ngày/ Date", "Số lượng", "Thành Tiền", "Bộ phận /Dept", "Hình ảnh", "Vị Trí", "Ghi Chú/ note", "Tình Trạng"];
const master = {
  name: "Danh sách",
  rows: [
    ["DANH SÁCH TÀI SẢN CỐ ĐỊNH"],
    header,
    ["I", "", "Nhà cửa vật kiến trúc", "", "", "2", "300"],
    ["1", "NX1", "Nhà xưởng A", "", "2015-01-02", "1", "100", "Xưởng", "", "X1", "", "Hoạt động bình thường"],
    ["2", "", "Cải tạo nền (phân bổ)", "", "", "0", "0", "Xưởng", "", "X1", "", ""],
    ["II", "", "Máy móc thiết bị", "", "", "3", "900"],
    ["1", "MMTB01 ", "Máy sấy CN hiệu ADC model ADS-50 - 20kg - D1", "S1", "2016-03-04", "1", "200", "Giặt X1", "", "X1", "kv giặt X1", "Hỏng bo mạch - máy ngừng hoạt động"],
    ["2", "MMTB02", "Máy gấp hiệu Girbau, model FL 2", "S2", "2016-03-04", "1", "300", "Ủi X1", "", "X1", "", "Không còn giá trị sử dụng"],
    ["3", "MMTB03", "Máy nén khí Kobelco model AG22", "S3", "2017-01-01", "1", "400", "Kỹ thuật", "", "nhà xe", "", "Hoạt động bình thường"],
    ["", "", "TỔNG CỘNG", "", "", "5", "1200"],
  ],
};
const machines = {
  name: "Danh sách MMTB",
  rows: [
    ["Stt", "Mã TSCĐ / Asset code", "Tên TSCĐ/ Asset name", "Seri No", "Bộ phận /Dept", "Hình ảnh", "Vị Trí", "Ghi Chú/ note", "Tình Trạng"],
    ["1", "MMTB01", "Máy sấy CN hiệu ADC model ADS-50 - 20kg - D1", "S1", "Giặt X1", "", "X1", "", ""],
    ["2", "MMTB09", "Máy giặt vắt hiệu Girbau model GS 1", "", "Giặt X1"],
  ],
};

describe("parseFixedAssetGrids", () => {
  const r = parseFixedAssetGrids([machines, master]);
  it("chọn sheet có nguyên giá làm danh sách chính", () => expect(r.master).toBe("Danh sách"));
  it("lấy đủ tài sản có mã, bỏ dòng không mã", () => {
    expect(r.rows.map((x) => x.code)).toEqual(["NX1", "MMTB01", "MMTB02", "MMTB03", "MMTB09"]);
    expect(r.skipped).toHaveLength(1);
  });
  it("đọc ngày, nguyên giá, nhóm, tình trạng", () => {
    const m = r.rows.find((x) => x.code === "MMTB01")!;
    expect(m.date).toBe("2016-03-04");
    expect(m.amount).toBe(200);
    expect(m.groupCode).toBe("MMTB");
    expect(m.categoryCode).toBe("MSCN");
    expect(m.status).toBe("BROKEN");
    expect(m.locationName).toBe("Khu giặt X1");
    expect(m.manufacturer).toBe("ADC");
    expect(m.model).toBe("ADS-50");
    expect(r.rows.find((x) => x.code === "MMTB02")!.status).toBe("STOPPED");
    expect(r.rows.find((x) => x.code === "NX1")!.categoryCode).toBe("NXVKT");
  });
  it("so sánh 2 sheet và đánh dấu chênh lệch", () => {
    expect(r.compared[0].onlyHere).toEqual(["MMTB09"]);
    expect(r.compared[0].missingHere).toEqual(["MMTB02", "MMTB03"]);
    expect(r.rows.find((x) => x.code === "MMTB09")!.flags).toHaveLength(1);
  });
  it("báo lỗi khi không có bảng TSCĐ", () => {
    expect(() => parseFixedAssetGrids([{ name: "x", rows: [["a", "b"]] }])).toThrow();
  });
});

describe("quy đổi", () => {
  it("tình trạng", () => {
    expect(statusFor("Rách đệm, hoạt động bình thường")).toBe("ACTIVE");
    expect(statusFor("còn dùng (hư hỏng: tróc sơn)")).toBe("ACTIVE");
    expect(statusFor("Máy không hoạt động, đang chờ sửa")).toBe("BROKEN");
    expect(statusFor("tháo nguồn, không sử dụng")).toBe("STOPPED");
    expect(statusFor(null)).toBe("ACTIVE");
  });
  it("bộ phận", () => {
    expect(deptFor("Đồng phục/ Kỹ thuật")).toBe("DP");
    expect(deptFor("checker đồ khách")).toBe("DP");
    expect(deptFor("Xếp khăn X1")).toBe("KK");
    expect(deptFor("KT")).toBe("KTOAN");
    expect(deptFor("lò hơi")).toBe("KT");
    expect(deptFor("")).toBeNull();
  });
  it("vị trí, nhóm, hãng", () => {
    expect(locationName("X2", null)).toBe("Xưởng 2");
    expect(locationName("X1", "KV ủi lô X1")).toBe("Khu ủi lô X1");
    expect(categoryFor("MMTB", "Hệ thống đường ống lò hơi")[0]).toBe("HTCH");
    expect(categoryFor("MMTB", "Lò hơi 3 tấn")[0]).toBe("NH");
    expect(makerModel("Máy ủi hút chân không Model classic 110 Pony - P1")).toEqual({ manufacturer: "Pony", model: "classic 110" });
  });

  it("ô gộp: không lặp giá trị sang ô khác, không đọc dòng chữ ký thành tài sản", async () => {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("giảm tscđ");
    ws.addRow(["Stt/ No", "Mã TSCĐ / Asset code", "Tên TSCĐ/ Asset name", "Seri No", "Ngày/ Date", "Số lượng/ Quantity", "Thành Tiền/ Amount"]);
    ws.addRow(["V", "", "TSCĐ Vô hình - PM máy tính", "", "", 2, 100]);
    ws.addRow([1, "PM01", "Phần mềm quản lý nhân sự", "", "2017-01-01", 1, 60]);
    ws.addRow([2, "PM02", "Phần mềm Fast", "", "2017-01-01", 1, 40]);
    ws.addRow([3, "PM03", "Phần mềm kèm theo", "", "2017-01-01", 1, null]);
    ws.mergeCells("G4:G5"); // Thành tiền gộp 2 dòng
    ws.addRow(["ĐẠI DIỆN CÔNG TY 559"]);
    ws.mergeCells("A6:C6"); // dòng chữ ký gộp ngang
    const buf = await wb.xlsx.writeBuffer();
    const p = parseFixedAssetGrids(await workbookToGrids(buf as ArrayBuffer));
    expect(p.rows.map((r) => r.code)).toEqual(["PM01", "PM02", "PM03"]);
    expect(p.rows.find((r) => r.code === "PM03")!.amount).toBeNull();
  });
});
