// Đọc file Excel "Danh mục TSCĐ" của xưởng (sheet có cột Mã TSCĐ | Tên TSCĐ | Seri | Ngày | Thành tiền | Bộ phận | Vị trí | Ghi chú | Tình trạng)
// và chuyển thành danh sách tài sản để nhập vào phần mềm. Hàm đọc lưới chữ là hàm thuần để dễ kiểm thử.
import { norm } from "./staff-import";

export type Grid = { name: string; rows: string[][] };
export type AssetStatusKey = "ACTIVE" | "MAINTENANCE" | "BROKEN" | "STOPPED" | "DISPOSED";

export type FixedAssetRow = {
  code: string;
  name: string;
  groupCode: string; // NX, MMTB, PTVT, TBQL, PM
  groupName: string; // tên nhóm TSCĐ trong sổ
  categoryCode: string;
  categoryName: string;
  serial: string | null;
  date: string | null; // yyyy-mm-dd
  amount: number | null;
  deptText: string | null;
  deptCode: string | null;
  locationName: string | null;
  area: string | null; // cột Ghi chú khi không phải khu vực
  condition: string | null;
  status: AssetStatusKey;
  manufacturer: string | null;
  model: string | null;
  sheet: string;
  flags: string[];
};

export type SkippedRow = { sheet: string; name: string; reason: string };

/** Nhóm TSCĐ theo sổ kế toán → nhóm thiết bị mặc định trong phần mềm */
export const FA_GROUPS: Record<string, { name: string; cat: [string, string] }> = {
  NX: { name: "Nhà cửa, vật kiến trúc", cat: ["NXVKT", "Nhà xưởng – vật kiến trúc"] },
  MMTB: { name: "Máy móc thiết bị", cat: ["KHAC", "Thiết bị phụ trợ khác"] },
  PTVT: { name: "Phương tiện vận tải", cat: ["PTVT", "Phương tiện vận tải"] },
  TBQL: { name: "Thiết bị quản lý", cat: ["TBQL", "Thiết bị quản lý"] },
  PM: { name: "TSCĐ vô hình – phần mềm", cat: ["PMVH", "Phần mềm (TSCĐ vô hình)"] },
};

/** Bộ phận mới (ngoài các bộ phận đã có từ danh sách nhân sự) */
export const EXTRA_DEPTS: Record<string, string> = { GN: "Giao nhận", KTOAN: "Kế toán", HCNS: "Hành chính – Nhân sự", QL: "Quản lý xưởng", KT: "Kỹ thuật – Bảo trì", GIAT: "Giặt – Sấy", UI: "Ủi quấn", KK: "Checker – Kiểm khăn", DP: "Đồ khách – Đồng phục" };

function groupFromTitle(t: string): string | null {
  const s = norm(t);
  if (/NHA CUA|VAT KIEN TRUC/.test(s)) return "NX";
  if (/MAY MOC/.test(s)) return "MMTB";
  if (/PHUONG TIEN/.test(s)) return "PTVT";
  if (/THIET BI QUAN LY/.test(s)) return "TBQL";
  if (/VO HINH|PHAN MEM/.test(s)) return "PM";
  return null;
}

function groupFromCode(code: string): string | null {
  const m = /^(MMTB|PTVT|TBQL|NX|PM)/i.exec(code);
  return m ? m[1].toUpperCase() : null;
}

/** Máy móc: đoán nhóm thiết bị theo tên máy */
export function categoryFor(groupCode: string, name: string): [string, string] {
  if (groupCode !== "MMTB") return FA_GROUPS[groupCode]?.cat ?? FA_GROUPS.MMTB.cat;
  const s = norm(name);
  if (/GIAT KHO|GIAT LIEN HOAN/.test(s)) return ["MGCN", "Máy giặt công nghiệp"];
  if (/GIAT VAT|VAT LY TAM/.test(s)) return ["MGV", "Máy giặt vắt"];
  if (/SAY/.test(s)) return ["MSCN", "Máy sấy công nghiệp"];
  if (/UI PHANG|UI THANG|RU ?-?LO|DUA DO VAO UI/.test(s)) return ["MLL", "Máy là lô"];
  if (/UI FORM/.test(s)) return ["MTF", "Máy thổi form"];
  if (/UI |BAN HUT|BAN LA/.test(s + " ")) return ["MLP", "Máy là phẳng"];
  if (/GAP|XEP/.test(s)) return ["MGD", "Máy gấp đồ"];
  if (/NEN KHI/.test(s)) return ["MNK", "Máy nén khí"];
  if (/DUONG ONG|VAN /.test(s + " ")) return ["HTCH", "Hệ thống cấp hơi"];
  if (/LO HOI/.test(s)) return ["NH", "Nồi hơi"];
  return FA_GROUPS.MMTB.cat;
}

/** Bộ phận ghi trong sổ → mã bộ phận trong phần mềm */
export function deptFor(text: string | null): string | null {
  if (!text) return null;
  const s = norm(text.split("/")[0]);
  if (!s) return null;
  if (s === "KT" || /KE TOAN/.test(s)) return "KTOAN";
  if (/KY THUAT|LO HOI/.test(s)) return "KT";
  if (/DO KHACH|DONG PHUC/.test(s)) return "DP";
  if (/CHECKER|XEP KHAN|KIEM KHAN/.test(s)) return "KK";
  if (/^GIAT/.test(s)) return "GIAT";
  if (/^UI/.test(s)) return "UI";
  if (/GIAO NHAN/.test(s)) return "GN";
  if (/HCNS|HANH CHINH|NHAN SU/.test(s)) return "HCNS";
  if (/^XUONG/.test(s)) return "QL";
  return null;
}

const isArea = (s: string) => /^(kv|khu|phòng|phong|phía|phia)\b/i.test(s.trim());

/** Tên vị trí gọn, dễ đọc */
export function locationName(pos: string | null, note: string | null): string | null {
  if (note && isArea(note)) {
    const t = note.trim().replace(/\s+/g, " ").replace(/^kv\b/i, "Khu");
    return t.charAt(0).toUpperCase() + t.slice(1);
  }
  if (!pos) return null;
  const p = pos.trim().replace(/\s+/g, " ");
  const s = norm(p);
  if (s === "X1") return "Xưởng 1";
  if (s === "X2") return "Xưởng 2";
  if (/^X1 ?-?X2$/.test(s.replace(/\s/g, ""))) return "Xưởng 1 – Xưởng 2";
  if (s === "VP") return "Văn phòng";
  return p.charAt(0).toUpperCase() + p.slice(1);
}

/** Tình trạng ghi trong biên bản kiểm kê → tình trạng máy */
export function statusFor(condition: string | null): AssetStatusKey {
  if (!condition) return "ACTIVE";
  const s = norm(condition);
  if (/BINH THUONG|CON DUNG/.test(s)) return "ACTIVE";
  if (/THANH LY XONG|DA THANH LY$/.test(s)) return "DISPOSED";
  if (/KHONG CON GIA TRI|KHONG SU DUNG|RA KHOI/.test(s)) return "STOPPED";
  if (/KHONG HOAT DONG|NGUNG HOAT DONG|CHO SUA|\bHONG\b|\bHU\b/.test(s)) return "BROKEN";
  return "ACTIVE";
}

const BRANDS = ["Pony", "Girbau", "ADC", "Renzacci", "Thermopatch", "Electrolux", "Kobelco", "Kia", "Isuzu", "Dell"];
export function makerModel(name: string): { manufacturer: string | null; model: string | null } {
  let manufacturer: string | null = null;
  for (const b of BRANDS) if (new RegExp(`\\b${b}\\b`, "i").test(name)) { manufacturer = b === "ADC" ? "ADC" : b; break; }
  if (!manufacturer && /\bAND\b/.test(name)) manufacturer = "ADC";
  const m = /model\s*:?\s*(.+)$/i.exec(name);
  let model: string | null = null;
  if (m) {
    model = m[1].split(/\s+-\s+|\s+\+\s+|\s+\(|\s+HĐ\b/)[0].replace(new RegExp(`\\s+(${BRANDS.join("|")})$`, "i"), "").trim() || null;
    if (model && model.length > 150) model = model.slice(0, 150);
  }
  return { manufacturer, model };
}

export const clean = (v: string | undefined) => {
  const t = (v ?? "").replace(/\s+/g, " ").trim();
  return t || null;
};

export function toDate(v: string | null): string | null {
  if (!v) return null;
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return null;
}

export function toNumber(v: string | null): number | null {
  if (!v) return null;
  const n = Number(v.replace(/[\s,]/g, ""));
  return Number.isFinite(n) ? n : null;
}

type Cols = { stt: number; code: number; name: number; serial: number; date: number; qty: number; amount: number; dept: number; pos: number; note: number; cond: number };

function findHeader(g: Grid): { row: number; cols: Cols } | null {
  for (let r = 0; r < Math.min(20, g.rows.length); r++) {
    const cells = g.rows[r].map((c) => norm(c ?? ""));
    const at = (re: RegExp) => cells.findIndex((c) => re.test(c));
    const code = at(/^MA TSCD/);
    const name = at(/^TEN TSCD/);
    if (code < 0 || name < 0) continue;
    return {
      row: r,
      cols: { stt: at(/^STT/), code, name, serial: at(/^SERI/), date: at(/^NGAY/), qty: at(/^SO LUONG/), amount: at(/^THANH TIEN/), dept: at(/^BO PHAN/), pos: at(/^VI TRI/), note: at(/^GHI CHU/), cond: at(/^TINH TRANG/) },
    };
  }
  return null;
}

/**
 * Đọc các sheet danh mục TSCĐ. Sheet có cột Thành tiền và nhiều dòng nhất là danh sách chính;
 * mã chỉ có ở sheet khác (ví dụ máy mới thêm vào danh sách MMTB) cũng được lấy, và được đánh dấu.
 */
export function parseFixedAssetGrids(grids: Grid[]) {
  const parsed: { sheet: string; hasAmount: boolean; rows: FixedAssetRow[]; skipped: SkippedRow[] }[] = [];
  for (const g of grids) {
    const h = findHeader(g);
    if (!h) continue;
    const { cols } = h;
    const get = (row: string[], i: number) => (i >= 0 ? clean(row[i]) : null);
    const rows: FixedAssetRow[] = [];
    const skipped: SkippedRow[] = [];
    let group: string | null = null;
    for (let r = h.row + 1; r < g.rows.length; r++) {
      const row = g.rows[r];
      const stt = get(row, cols.stt);
      const code = get(row, cols.code)?.toUpperCase().replace(/\s/g, "") ?? null;
      const name = get(row, cols.name);
      if (stt && /^(I|II|III|IV|V|VI|VII|VIII|IX|X)$/i.test(stt) && name) {
        group = groupFromTitle(name);
        continue;
      }
      if (!name) continue;
      if (/^TONG CONG/.test(norm(name)) || /^TONG CONG/.test(norm(stt ?? ""))) continue;
      if (!code) {
        if (stt && /^\d+$/.test(stt)) skipped.push({ sheet: g.name, name, reason: "Không có mã TSCĐ (giá trị đã phân bổ vào tài sản khác)" });
        continue;
      }
      // Mã TSCĐ dạng chữ + số (NX1, MMTB21, PM01…); dòng chữ ký, tiêu đề cuối bảng không phải tài sản
      if (!/^[A-Z]{1,8}\d+[A-Z0-9.\-]*$/.test(code)) continue;
      const qty = toNumber(get(row, cols.qty));
      if (qty === 0) {
        skipped.push({ sheet: g.name, name, reason: "Số lượng bằng 0" });
        continue;
      }
      const gc = groupFromCode(code) ?? group ?? "MMTB";
      const [categoryCode, categoryName] = categoryFor(gc, name);
      const note = get(row, cols.note);
      const condition = get(row, cols.cond);
      const deptText = get(row, cols.dept);
      const amount = toNumber(get(row, cols.amount));
      rows.push({
        code, name, groupCode: gc, groupName: FA_GROUPS[gc]?.name ?? gc, categoryCode, categoryName,
        serial: get(row, cols.serial), date: toDate(get(row, cols.date)), amount: amount && amount > 0 ? Math.round(amount) : null,
        deptText, deptCode: deptFor(deptText), locationName: locationName(get(row, cols.pos), note), area: note && !isArea(note) ? note : null,
        condition, status: statusFor(condition), ...makerModel(name), sheet: g.name, flags: [],
      });
    }
    parsed.push({ sheet: g.name, hasAmount: cols.amount >= 0, rows, skipped });
  }
  if (!parsed.length) throw new Error("Không tìm thấy bảng có cột Mã TSCĐ và Tên TSCĐ trong file");

  parsed.sort((a, b) => Number(b.hasAmount) - Number(a.hasAmount) || b.rows.length - a.rows.length);
  const [master, ...others] = parsed;
  const byCode = new Map<string, FixedAssetRow>();
  const duplicates: string[] = [];
  for (const r of master.rows) {
    if (byCode.has(r.code)) duplicates.push(r.code);
    else byCode.set(r.code, r);
  }
  const compared: { sheet: string; onlyHere: string[]; missingHere: string[] }[] = [];
  for (const o of others) {
    const codes = new Set(o.rows.map((r) => r.code));
    const groups = new Set(o.rows.map((r) => r.groupCode));
    const onlyHere: string[] = [];
    for (const r of o.rows) {
      const m = byCode.get(r.code);
      if (m) {
        if (!m.condition && r.condition) m.condition = r.condition;
        continue;
      }
      r.flags.push(`Chỉ có trong sheet “${o.sheet}” (chưa có ngày đưa vào dùng và nguyên giá)`);
      byCode.set(r.code, r);
      onlyHere.push(r.code);
    }
    const missingHere = master.rows.filter((r) => groups.has(r.groupCode) && !codes.has(r.code)).map((r) => r.code);
    for (const c of missingHere) byCode.get(c)!.flags.push(`Không có trong sheet “${o.sheet}”`);
    compared.push({ sheet: o.sheet, onlyHere, missingHere });
  }
  return {
    master: master.sheet,
    rows: [...byCode.values()],
    skipped: parsed.flatMap((p) => p.skipped.filter((s) => p === master || !master.rows.some((m) => m.name === s.name))),
    compared,
    duplicates,
  };
}

export type FixedAssetParse = ReturnType<typeof parseFixedAssetGrids>;

/** Đọc file .xlsx thành lưới chữ (ngày → yyyy-mm-dd, số giữ nguyên) */
export async function workbookToGrids(buf: ArrayBuffer | Buffer): Promise<Grid[]> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await wb.xlsx.load(buf as any);
  return wb.worksheets.map((ws) => {
    const rows: string[][] = [];
    ws.eachRow({ includeEmpty: true }, (row, r) => {
      const out: string[] = [];
      row.eachCell({ includeEmpty: true }, (c, i) => {
        // Ô gộp: chỉ ô đầu giữ giá trị. Thư viện đọc Excel lặp lại giá trị ở các ô còn lại của vùng gộp,
        // làm cộng trùng tiền (ô Thành tiền gộp 2 dòng) hoặc đọc nhầm dòng chữ ký thành tài sản.
        out[i - 1] = c.isMerged && c.master && c.master.address !== c.address ? "" : cellText(c.value);
      });
      rows[r - 1] = out;
    });
    for (let i = 0; i < rows.length; i++) rows[i] ??= [];
    return { name: ws.name, rows };
  });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function cellText(v: any): string {
  if (v == null) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    if ("richText" in v) return v.richText.map((x: { text: string }) => x.text).join("");
    if ("result" in v) return cellText(v.result);
    if ("text" in v) return String(v.text ?? "");
    return "";
  }
  return String(v);
}

/** Đọc bản xuất dạng chữ (mỗi sheet bắt đầu bằng "## Sheet: tên", cột cách nhau bằng Tab) – dùng khi kiểm thử */
export function textToGrids(text: string): Grid[] {
  const grids: Grid[] = [];
  let cur: Grid | null = null;
  for (const line of text.split(/\r?\n/)) {
    const m = /^## Sheet: (.+)$/.exec(line);
    if (m) {
      cur = { name: m[1].trim(), rows: [] };
      grids.push(cur);
      continue;
    }
    cur?.rows.push(line.split("\t"));
  }
  return grids;
}
