import "server-only";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";

// Tạo file PDF bằng pdfmake, dùng phông Roboto (đủ dấu tiếng Việt).
// Phông được nạp vào bộ nhớ, pdfmake không được đọc file hay tải gì khác từ mạng.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type PdfMake = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type DocDef = Record<string, any>;

let instance: PdfMake | null = null;

function pdfmake(): PdfMake {
  if (instance) return instance;
  const req = createRequire(import.meta.url);
  const pm = req("pdfmake");
  // Đường dẫn tính từ thư mục chạy app (bộ đóng gói của Next làm sai require.resolve)
  const dir = path.join(process.cwd(), "node_modules", "pdfmake", "fonts", "Roboto");
  const files = { normal: "Roboto-Regular.ttf", bold: "Roboto-Medium.ttf", italics: "Roboto-Italic.ttf", bolditalics: "Roboto-MediumItalic.ttf" };
  for (const f of Object.values(files)) pm.sharedVirtualfs.writeFileSync(f, readFileSync(path.join(dir, f)));
  pm.setFonts({ Roboto: files });
  pm.setUrlAccessPolicy(() => false);
  pm.setLocalAccessPolicy(() => false);
  instance = pm;
  return pm;
}

export const PDF_MIME = "application/pdf";

export async function renderPdf(doc: DocDef): Promise<Buffer> {
  const out = pdfmake().createPdf({
    pageSize: "A4",
    pageMargins: [36, 48, 36, 44],
    defaultStyle: { font: "Roboto", fontSize: 9, lineHeight: 1.15 },
    styles: {
      title: { fontSize: 15, bold: true, color: "#0b1f3a", margin: [0, 0, 0, 2] },
      sub: { fontSize: 9, color: "#64748b", margin: [0, 0, 0, 10] },
      h2: { fontSize: 11.5, bold: true, color: "#0b1f3a", margin: [0, 12, 0, 6] },
      th: { bold: true, color: "#ffffff", fillColor: "#0b1f3a" },
      muted: { color: "#64748b" },
    },
    footer: (page: number, pages: number) => ({ text: `Trang ${page}/${pages}`, alignment: "right", margin: [0, 12, 36, 0], fontSize: 8, color: "#94a3b8" }),
    ...doc,
  });
  return Buffer.from(await out.getBuffer());
}

/** Bảng có dòng tiêu đề màu, kẻ dòng mảnh, tự lặp tiêu đề khi sang trang */
export function table(headers: string[], rows: (string | number | null | undefined)[][], widths?: (string | number)[], align?: ("left" | "right" | "center")[]) {
  return {
    table: {
      headerRows: 1,
      widths: widths ?? headers.map(() => "auto"),
      body: [
        headers.map((h, i) => ({ text: h, style: "th", alignment: align?.[i] ?? "left" })),
        ...rows.map((r) => r.map((c, i) => ({ text: c == null || c === "" ? "—" : String(c), alignment: align?.[i] ?? "left" }))),
      ],
    },
    layout: {
      hLineWidth: (i: number) => (i <= 1 ? 0 : 0.5),
      vLineWidth: () => 0,
      hLineColor: () => "#e2e8f0",
      paddingTop: () => 3,
      paddingBottom: () => 3,
    },
    margin: [0, 0, 0, 4],
  };
}

/** Hai cột "nhãn: giá trị" */
export function infoGrid(pairs: [string, string | number | null | undefined][]) {
  const half = Math.ceil(pairs.length / 2);
  const col = (list: typeof pairs) => ({
    width: "*",
    table: { widths: [95, "*"], body: list.map(([k, v]) => [{ text: k, style: "muted" }, { text: v == null || v === "" ? "—" : String(v) }]) },
    layout: "noBorders",
  });
  return { columns: [col(pairs.slice(0, half)), col(pairs.slice(half))], columnGap: 16 };
}
