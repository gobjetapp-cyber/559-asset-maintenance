// Định dạng số, tiền, ngày theo kiểu Việt Nam

export function money(v: number | string | null | undefined, withUnit = true) {
  if (v == null || v === "") return "—";
  const n = typeof v === "string" ? Number(v) : v;
  if (!Number.isFinite(n)) return "—";
  const s = Math.round(n).toLocaleString("vi-VN");
  return withUnit ? `${s} đ` : s;
}

export function moneyShort(v: number) {
  if (Math.abs(v) >= 1e9) return `${(v / 1e9).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} tỷ`;
  if (Math.abs(v) >= 1e6) return `${(v / 1e6).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} tr`;
  if (Math.abs(v) >= 1e3) return `${(v / 1e3).toLocaleString("vi-VN", { maximumFractionDigits: 0 })} k`;
  return String(v);
}

export function num(v: number | string | null | undefined, digits = 2) {
  if (v == null || v === "") return "—";
  const n = typeof v === "string" ? Number(v) : v;
  return n.toLocaleString("vi-VN", { maximumFractionDigits: digits });
}

const pad = (n: number) => String(n).padStart(2, "0");

/** dd/mm/yyyy */
export function date(v: string | Date | null | undefined) {
  if (!v) return "—";
  const d = typeof v === "string" ? new Date(v) : v;
  if (Number.isNaN(d.getTime())) return "—";
  // Ngày lưu dạng DATE (UTC 00:00) → dùng UTC để không lệch ngày
  if (typeof v === "string" && /T00:00:00(\.000)?Z$/.test(v))
    return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/** dd/mm/yyyy hh:mm */
export function dateTime(v: string | Date | null | undefined) {
  if (!v) return "—";
  const d = typeof v === "string" ? new Date(v) : v;
  if (Number.isNaN(d.getTime())) return "—";
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** yyyy-mm-dd cho ô nhập ngày */
export function toDateInput(v: string | Date | null | undefined) {
  if (!v) return "";
  const s = typeof v === "string" ? v : v.toISOString();
  return s.slice(0, 10);
}

/** yyyy-mm-ddThh:mm (giờ máy) cho ô nhập ngày giờ */
export function toDateTimeInput(v: string | Date | null | undefined) {
  if (!v) return "";
  const d = typeof v === "string" ? new Date(v) : v;
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function minutesToText(m: number | null | undefined) {
  if (m == null) return "—";
  if (m < 60) return `${m} phút`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h < 24) return r ? `${h} giờ ${r} phút` : `${h} giờ`;
  const d = Math.floor(h / 24);
  const hh = h % 24;
  return hh ? `${d} ngày ${hh} giờ` : `${d} ngày`;
}
