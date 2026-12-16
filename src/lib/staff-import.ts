// Đọc file "Báo cáo nhân sự" của xưởng (sheet có cột MSNV | Họ Tên | Chức danh)
// và chọn những người liên quan đến máy móc – bảo trì, dựa vào bộ phận + chức danh.
import ExcelJS from "exceljs";
import type { RoleCode } from "./permissions";

export type StaffRow = {
  employeeCode: string;
  fullName: string;
  jobTitle: string;
  section: string; // bộ phận trong file (ví dụ "GIẶT")
  deptCode: string | null;
  role: RoleCode | null; // null = không liên quan, không tạo tài khoản
};

/** Bỏ dấu, viết hoa để so khớp chữ */
export function norm(s: string) {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toUpperCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Bộ phận trong file → bộ phận trong app */
export const STAFF_DEPTS: Record<string, { code: string; name: string }> = {
  "GIAM SAT": { code: "QL", name: "Quản lý xưởng" },
  "KY THUAT": { code: "KT", name: "Kỹ thuật – Bảo trì" },
  GIAT: { code: "GIAT", name: "Giặt – Sấy" },
  "UI QUAN": { code: "UI", name: "Ủi quấn" },
  "CHECKER - KIEM KHAN": { code: "KK", name: "Checker – Kiểm khăn" },
  "DO KHACH - DONG PHUC": { code: "DP", name: "Đồ khách – Đồng phục" },
};

/**
 * Vai trò theo chức danh:
 * - Quản lý xưởng, Phó quản lý xưởng, Trưởng/Phụ trách Kỹ thuật, Phó Giám đốc → QUẢN LÝ XƯỞNG
 * - Phụ trách ca Kỹ thuật, NV Kỹ thuật → NHÂN VIÊN BẢO TRÌ
 * - Mọi người ở bộ phận Giặt, Ủi quấn, Checker – Kiểm khăn, Đồ khách – Đồng phục → NHÂN VIÊN VẬN HÀNH
 * - Văn phòng, kế toán, bảo vệ, giao nhận, lái xe, nhà ăn, tạp vụ → không tạo tài khoản
 */
export function roleFor(title: string, section: string): RoleCode | null {
  const t = norm(title);
  const s = norm(section);
  if (/QUAN LY XUONG/.test(t) || /PHO GIAM DOC/.test(t)) return "MANAGER";
  if (s === "KY THUAT" || /KY THUAT/.test(t)) {
    if (/^(TP|PT) KY THUAT/.test(t) || /TRUONG PHONG/.test(t)) return "MANAGER";
    return "TECHNICIAN";
  }
  if (["GIAT", "UI QUAN", "CHECKER - KIEM KHAN", "DO KHACH - DONG PHUC"].includes(s)) return "OPERATOR";
  return null;
}

function text(v: ExcelJS.CellValue): string {
  if (v == null) return "";
  if (typeof v === "object") {
    if ("richText" in v) return v.richText.map((x) => x.text).join("");
    if ("result" in v) return String(v.result ?? "");
    if ("text" in v) return String(v.text ?? "");
    return "";
  }
  return String(v);
}

/** Đọc file Excel. Trả về tất cả nhân viên (kể cả người không liên quan, role = null) */
export async function parseStaffWorkbook(buf: ArrayBuffer | Buffer): Promise<{ sheet: string; rows: StaffRow[] }> {
  const wb = new ExcelJS.Workbook();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await wb.xlsx.load(buf as any);
  // Chọn sheet có dòng tiêu đề MSNV / Họ Tên / Chức danh; ưu tiên sheet ngày mới nhất (đứng trước "Sheet2")
  let best: { ws: ExcelJS.Worksheet; header: number; cols: { ms: number; name: number; title: number } } | null = null;
  for (const ws of wb.worksheets) {
    for (let r = 1; r <= Math.min(15, ws.rowCount); r++) {
      const row = ws.getRow(r);
      const cols = { ms: 0, name: 0, title: 0 };
      row.eachCell((c, i) => {
        const t = norm(text(c.value));
        if (t === "MSNV" || t === "MA NV" || t === "MA SO NHAN VIEN") cols.ms ||= i;
        else if (t === "HO TEN" || t === "HO VA TEN") cols.name ||= i;
        else if (t === "CHUC DANH" || t === "CHUC VU") cols.title ||= i;
      });
      if (cols.ms && cols.name && cols.title) {
        best = { ws, header: r, cols };
        break;
      }
    }
    if (best) break;
  }
  if (!best) throw new Error("Không tìm thấy bảng có cột MSNV, Họ Tên, Chức danh trong file");
  const { ws, header, cols } = best;
  const rows: StaffRow[] = [];
  const seen = new Set<string>();
  let section = "";
  for (let r = header + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const ms = text(row.getCell(cols.ms).value).trim();
    const name = text(row.getCell(cols.name).value).trim().replace(/\s+/g, " ");
    const title = text(row.getCell(cols.title).value).trim();
    if (!ms && !name && !title) continue;
    if (norm(ms) === "MSNV") continue; // dòng tiêu đề lặp lại
    // Dòng tiêu đề bộ phận: mã trùng chức danh / không phải mã số
    const isCode = /^[A-Za-z]{0,3}\d+$/.test(ms);
    if (!isCode) {
      if (/^TOTAL/i.test(norm(ms || title))) break;
      section = (title || ms || section).trim();
      continue;
    }
    if (!name || seen.has(ms.toUpperCase())) continue;
    seen.add(ms.toUpperCase());
    const role = roleFor(title, section);
    rows.push({
      employeeCode: ms.toUpperCase(),
      fullName: name,
      jobTitle: title,
      section,
      deptCode: STAFF_DEPTS[norm(section)]?.code ?? (role === "MANAGER" ? "QL" : null),
      role,
    });
  }
  return { sheet: ws.name, rows };
}

/** Tên đăng nhập = "nv" + mã số nhân viên, ví dụ MSNV 185 → nv185 */
export const usernameFor = (employeeCode: string) => "nv" + employeeCode.toLowerCase().replace(/[^a-z0-9]/g, "");
