// Đọc biên bản kiểm kê công cụ dụng cụ (CCDC) và danh sách CCDC hư hỏng của xưởng.
// Hàm thuần, chỉ làm việc với lưới chữ, để dễ kiểm thử.
import { norm } from "./staff-import";
import { clean, toDate, toNumber, type Grid } from "./fixed-asset-import";

export type ToolStatusKey = "IN_USE" | "UNUSED" | "DAMAGED" | "DISPOSED";

export type ToolRow = {
  key: string;
  name: string;
  section: string | null;
  groupCode: string | null;
  unit: string | null;
  quantity: number;
  damagedQty: number;
  value: number | null;
  date: string | null;
  dateText: string | null;
  location: string | null;
  usedBy: string | null;
  condition: string | null;
  note: string | null;
  status: ToolStatusKey;
  flags: string[];
  sheet: string;
};

export type ToolSkipped = { sheet: string; name: string; reason: string };
/** Tổng ghi trên dòng tiêu đề khu vực của sổ, so với cộng từng dòng */
export type ToolTotalCheck = { sheet: string; section: string; bookQty: number | null; bookValue: number | null; qty: number; value: number };

const lowerVi = (s: string) => s.toLocaleLowerCase("vi");
const title = (s: string) => {
  const t = lowerVi(s.replace(/\s+/g, " ").trim());
  return t.charAt(0).toLocaleUpperCase("vi") + t.slice(1);
};

/** Chuẩn hóa tên bộ phận sử dụng (sổ ghi nhiều kiểu: VP, X1, xưởng 1, Xưởng …) */
export function usedByName(v: string | null): string | null {
  if (!v) return null;
  const n = norm(v).replace(/\s+/g, " ").trim();
  if (!n) return null;
  if (/^VP$|^VAN PHONG/.test(n)) return "Văn phòng";
  if (/^(X|XUONG) ?1$/.test(n)) return "Xưởng 1";
  if (/^(X|XUONG) ?2$/.test(n)) return "Xưởng 2";
  if (/^XUONG$/.test(n)) return "Xưởng (dùng chung)";
  if (/^NHA AN/.test(n)) return "Nhà ăn";
  if (/^K[YI] THUAT/.test(n)) return "Kỹ thuật";
  if (/^P\.? ?HOP|^PHONG HOP/.test(n)) return "Phòng họp";
  if (/^BAO VE/.test(n)) return "Bảo vệ";
  if (/^XE TAI/.test(n)) return "Xe tải";
  if (/^HCNS/.test(n)) return "Hành chính – Nhân sự";
  if (/^KE TOAN/.test(n)) return "Kế toán";
  if (/^GIAO NHAN/.test(n)) return "Giao nhận";
  return title(v);
}

const DISPOSED_RE = /thanh ly/;
const KEEP_RE = /(thay( the| moi)?\b.*\b(cu|bi) .*hu)|chi con|van c.n dung|da lay ve du|con dung/;
const PARTIAL_RE = /da hong, con|hong \d|\d+ (cai|chiec|den)[^,]*hong/;
const DAMAGED_RE = /hu hong|\bhu\b|\bhong\b|con xac/;
const UNUSED_RE = /khong dung|ko su dung|khong su dung|khong con su dung/;
const REVIEW_RE = /thieu|that lac|chua kiem|giu tam|muon|xuong cap|khong ro/;

const low = (s: string) => norm(s).toLowerCase();

/** Đọc tình trạng từ cột tình trạng và ghi chú trên sổ */
export function toolStatusFor(condition: string | null, notes: string | null): { status: ToolStatusKey; flags: string[] } {
  const c = low(condition ?? "");
  const all = `${c} ${low(notes ?? "")}`;
  const flags: string[] = [];
  let status: ToolStatusKey = "IN_USE";
  if (DISPOSED_RE.test(c)) status = "DISPOSED";
  else if (PARTIAL_RE.test(c)) flags.push("Một phần đã hỏng, cần kiểm lại số lượng");
  else if (KEEP_RE.test(c)) {
    if (/chi con/.test(c)) flags.push("Sổ ghi đã hỏng một phần, cần kiểm lại");
  } else if (DAMAGED_RE.test(c)) status = "DAMAGED";
  else if (UNUSED_RE.test(all)) status = "UNUSED";
  if (REVIEW_RE.test(all)) flags.push("Sổ ghi thiếu, thất lạc, đang mượn hoặc chưa kiểm");
  return { status, flags };
}

type Cols = { stt: number; group: number; name: number; date: number; unit: number; qty: number; amount: number; pos: number; dept: number; cond: number; last: number };

function findHeader(g: Grid): { row: number; cols: Cols } | null {
  for (let r = 0; r < Math.min(20, g.rows.length); r++) {
    const cells = g.rows[r].map((c) => norm(c ?? "").trim());
    const at = (re: RegExp) => cells.findIndex((c) => re.test(c));
    const name = at(/^TEN (HANG|CCDC|CONG CU)/);
    const unit = at(/^DVT$/);
    if (name < 0 || unit < 0) continue;
    const total = at(/^TONG$|^SO LUONG/);
    const sub = (g.rows[r + 1] ?? []).map((c) => norm(c ?? "").trim());
    const qty = sub.findIndex((c) => /^SO LUONG/.test(c)) >= 0 ? sub.findIndex((c) => /^SO LUONG/.test(c)) : total;
    const amountSub = sub.findIndex((c) => /^THANH TIEN/.test(c));
    const cols: Cols = {
      stt: at(/^STT$/),
      group: at(/^MA$/),
      name,
      date: at(/^NGAY/),
      unit,
      qty,
      amount: amountSub >= 0 ? amountSub : at(/^THANH TIEN/),
      pos: at(/^VI TRI/),
      dept: at(/^BO PHAN/),
      cond: at(/^TINH TRANG/),
      last: cells.reduce((m, c, i) => (c ? i : m), 0),
    };
    if (cols.qty < 0 || cols.stt < 0) continue;
    return { row: r + (amountSub >= 0 ? 1 : 0), cols };
  }
  return null;
}

const isLetter = (s: string | null) => !!s && /^[A-Z]$/.test(s);
const isUpperTitle = (s: string) => s === s.toLocaleUpperCase("vi") && /[A-ZĐ]/.test(norm(s));

/** Đọc một sheet CCDC thành các dòng; sheet hư hỏng thì mọi dòng mặc định là hư hỏng */
function parseSheet(g: Grid, damagedList: boolean, skipped: ToolSkipped[], totals: ToolTotalCheck[]): ToolRow[] {
  const h = findHeader(g);
  if (!h) return [];
  const c = h.cols;
  const cell = (row: string[], i: number) => (i >= 0 ? clean(row[i]) : null);
  const out: ToolRow[] = [];
  const keys = new Map<string, number>();
  let section: string | null = null;
  let sectionLetter = "";
  let sub: string | null = null;
  for (let r = h.row + 1; r < g.rows.length; r++) {
    const row = g.rows[r] ?? [];
    const stt = cell(row, c.stt);
    const name = cell(row, c.name);
    if (!name && !stt) continue;
    if (name && /^TONG CONG/.test(norm(name))) continue;
    const unit = cell(row, c.unit);
    const dateRaw = cell(row, c.date);
    const book = () => ({ bookQty: toNumber(cell(row, c.qty)), bookValue: toNumber(cell(row, c.amount)), qty: 0, value: 0 });
    if (isLetter(stt) && name) {
      section = title(name);
      sectionLetter = stt!;
      sub = null;
      totals.push({ sheet: g.name, section, ...book() });
      continue;
    }
    if (name && !unit && !dateRaw && isUpperTitle(name)) {
      sub = title(name);
      totals.push({ sheet: g.name, section: `${section} › ${sub}`, ...book() });
      continue;
    }
    if (!name) continue;
    const qty = toNumber(cell(row, c.qty));
    if (qty == null || qty <= 0) {
      skipped.push({ sheet: g.name, name, reason: "Không ghi số lượng" });
      continue;
    }
    // Các cột không có tiêu đề phía sau là ghi chú thêm của người kiểm kê
    const extra = row.slice(c.last + 1).map((x) => clean(x)).filter((x): x is string => !!x && toNumber(x) == null);
    const extraAfterCond = c.cond >= 0 ? row.slice(c.cond + 1, c.last + 1).map((x) => clean(x)).filter((x): x is string => !!x && toNumber(x) == null) : [];
    const notes = [...extraAfterCond, ...extra].join(" · ") || null;
    const condition = cell(row, c.cond);
    const st = toolStatusFor(condition, notes);
    let status = st.status;
    if (damagedList && status === "IN_USE") status = "DAMAGED";
    const date = toDate(dateRaw);
    const base = `${damagedList ? "HH" : "KK"}|${sectionLetter}|${stt ?? ""}|${norm(name).replace(/\W+/g, "").slice(0, 24)}`;
    const n = (keys.get(base) ?? 0) + 1;
    keys.set(base, n);
    const flags = [...st.flags];
    const value = toNumber(cell(row, c.amount));
    if (value == null) flags.push("Sổ không ghi thành tiền");
    if (dateRaw && !date) flags.push(`Ngày đưa vào dùng ghi là "${dateRaw}"`);
    out.push({
      key: n > 1 ? `${base}#${n}` : base,
      name,
      section: section ? (sub ? `${section} › ${sub}` : section) : null,
      groupCode: cell(row, c.group),
      unit,
      quantity: Math.round(qty),
      damagedQty: status === "DAMAGED" || status === "DISPOSED" ? Math.round(qty) : 0,
      value: value == null ? null : Math.round(value),
      date,
      dateText: dateRaw && !date ? dateRaw : null,
      location: cell(row, c.pos),
      usedBy: usedByName(cell(row, c.dept)),
      condition,
      note: notes,
      status,
      flags,
      sheet: g.name,
    });
  }
  return out;
}

const isToolSheet = (g: Grid) => /CCDC|CONG CU/.test(norm(g.name));
const isDamagedSheet = (g: Grid) => /HU HONG|HONG/.test(norm(g.name));

/** Ghép danh sách hư hỏng vào biên bản kiểm kê: cùng tên và ngày đưa vào dùng */
export function parseToolGrids(grids: Grid[]) {
  const skipped: ToolSkipped[] = [];
  const totals: ToolTotalCheck[] = [];
  const tools: ToolRow[] = [];
  const damaged: ToolRow[] = [];
  const sheets: string[] = [];
  for (const g of grids.filter(isToolSheet)) {
    const rows = parseSheet(g, isDamagedSheet(g), skipped, totals);
    if (!rows.length) continue;
    sheets.push(g.name);
    (isDamagedSheet(g) ? damaged : tools).push(...rows);
  }

  const used = new Set<number>();
  const same = (a: string | null, b: string | null) => !!a && !!b && low(a).replace(/\s+/g, " ").trim() === low(b).replace(/\s+/g, " ").trim();
  let matched = 0;
  const onlyDamaged: ToolRow[] = [];
  for (const d of damaged) {
    const cands = tools.map((t, i) => ({ t, i })).filter(({ t, i }) => !used.has(i) && same(t.name, d.name) && (t.date === d.date || (!t.date && !d.date)));
    const score = (t: ToolRow) => (same(t.location, d.location) ? 4 : 0) + (t.usedBy === d.usedBy ? 2 : 0) + (t.quantity === d.quantity ? 1 : 0);
    const best = cands.sort((a, b) => score(b.t) - score(a.t))[0];
    if (!best) {
      onlyDamaged.push({ ...d, section: "Chỉ có trong danh sách hư hỏng", flags: [...d.flags, "Không thấy trong biên bản kiểm kê, nhập riêng để không sót"] });
      continue;
    }
    used.add(best.i);
    matched++;
    const t = best.t;
    const dq = Math.min(t.quantity, d.quantity);
    t.damagedQty = Math.max(t.damagedQty, dq);
    if (dq >= t.quantity) t.status = d.status;
    else t.flags.push(`Danh sách hư hỏng ghi ${d.quantity}/${t.quantity} ${t.unit ?? ""}`.trim());
    if (d.quantity > t.quantity) t.flags.push(`Danh sách hư hỏng ghi ${d.quantity}, nhiều hơn số trên biên bản (${t.quantity})`);
    if (d.condition) t.condition = [t.condition, `DS hư hỏng: ${d.condition}`].filter(Boolean).join(" · ");
  }
  // So tổng ghi trên sổ với cộng từng dòng (khu vực lớn gồm cả các khu con)
  for (const t of totals) {
    const inSec = tools.filter((r) => r.sheet === t.sheet && (r.section === t.section || r.section?.startsWith(`${t.section} › `)));
    t.qty = inSec.reduce((a, r) => a + r.quantity, 0);
    t.value = inSec.reduce((a, r) => a + (r.value ?? 0), 0);
  }
  const mismatched = totals.filter((t) => (t.bookQty != null && t.bookQty !== t.qty) || (t.bookValue != null && Math.abs(t.bookValue - t.value) > 1000));
  const rows = [...tools, ...onlyDamaged];
  return { sheets, rows, skipped, matched, onlyDamaged: onlyDamaged.length, damagedListed: damaged.length, totals, mismatched };
}

export type ToolParse = ReturnType<typeof parseToolGrids>;
