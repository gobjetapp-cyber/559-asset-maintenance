import "server-only";
import ExcelJS from "exceljs";

export type Col = { header: string; key: string; width?: number; type?: "money" | "number" | "date" | "datetime" | "text" };
export type SheetSpec = { name: string; title?: string; subtitle?: string; columns: Col[]; rows: Record<string, unknown>[]; totals?: Record<string, unknown> };

/** Tạo file Excel nhiều trang, có tiêu đề, định dạng tiền/ngày kiểu Việt Nam */
export async function buildWorkbook(sheets: SheetSpec[]) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "559 ASSET & MAINTENANCE";
  wb.created = new Date();
  for (const s of sheets) {
    const ws = wb.addWorksheet(s.name.slice(0, 31));
    let r = 1;
    if (s.title) {
      ws.mergeCells(r, 1, r, Math.max(1, s.columns.length));
      const c = ws.getCell(r, 1);
      c.value = s.title;
      c.font = { bold: true, size: 14, color: { argb: "FF0B1F3A" } };
      r++;
      if (s.subtitle) {
        ws.mergeCells(r, 1, r, Math.max(1, s.columns.length));
        ws.getCell(r, 1).value = s.subtitle;
        ws.getCell(r, 1).font = { italic: true, size: 10, color: { argb: "FF64748B" } };
        r++;
      }
      r++;
    }
    const headerRow = ws.getRow(r);
    s.columns.forEach((col, i) => {
      const cell = headerRow.getCell(i + 1);
      cell.value = col.header;
      cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0B1F3A" } };
      cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
      cell.border = { top: { style: "thin" }, bottom: { style: "thin" }, left: { style: "thin" }, right: { style: "thin" } };
      ws.getColumn(i + 1).width = col.width ?? Math.max(12, col.header.length + 4);
    });
    headerRow.height = 30;
    ws.views = [{ state: "frozen", ySplit: r }];
    const firstData = r + 1;
    for (const row of s.rows) {
      r++;
      const xr = ws.getRow(r);
      s.columns.forEach((col, i) => {
        const cell = xr.getCell(i + 1);
        cell.value = convert(row[col.key], col.type) as ExcelJS.CellValue;
        applyFormat(cell, col.type);
        cell.border = { bottom: { style: "hair", color: { argb: "FFCBD5E1" } } };
        cell.alignment = { vertical: "top", wrapText: col.type === "text" || !col.type };
      });
    }
    if (s.totals) {
      r++;
      const xr = ws.getRow(r);
      s.columns.forEach((col, i) => {
        const cell = xr.getCell(i + 1);
        if (s.totals![col.key] !== undefined) cell.value = convert(s.totals![col.key], col.type) as ExcelJS.CellValue;
        applyFormat(cell, col.type);
        cell.font = { bold: true };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEFF6FF" } };
      });
    }
    if (s.rows.length) ws.autoFilter = { from: { row: firstData - 1, column: 1 }, to: { row: firstData - 1, column: s.columns.length } };
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

function convert(v: unknown, type?: Col["type"]) {
  if (v === null || v === undefined || v === "") return null;
  if (type === "money" || type === "number") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  if (type === "date" || type === "datetime") {
    const d = v instanceof Date ? v : new Date(String(v));
    if (Number.isNaN(d.getTime())) return null;
    // Excel không có múi giờ: chuyển về giờ Việt Nam để hiển thị đúng
    if (type === "date") return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    return new Date(d.getTime() + 7 * 3600_000);
  }
  if (typeof v === "boolean") return v ? "Có" : "Không";
  return typeof v === "object" ? JSON.stringify(v) : v;
}

function applyFormat(cell: ExcelJS.Cell, type?: Col["type"]) {
  if (type === "money") cell.numFmt = "#,##0";
  else if (type === "number") cell.numFmt = "#,##0.##";
  else if (type === "date") cell.numFmt = "dd/mm/yyyy";
  else if (type === "datetime") cell.numFmt = "dd/mm/yyyy hh:mm";
}

export function fileResponse(buf: Buffer | Uint8Array, filename: string, mime: string) {
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": mime,
      "Content-Disposition": `attachment; filename="${filename.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").replace(/[^\w.\-]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
      "Cache-Control": "no-store",
    },
  });
}

export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export function stamp() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
}
