import { api } from "@/lib/api";
import { badRequest } from "@/lib/errors";
import { workbookToGrids } from "@/lib/fixed-asset-import";
import { parseToolGrids } from "@/lib/tool-import";
import { applyTools, previewTools } from "@/lib/tool-apply";

/**
 * Nhập công cụ dụng cụ từ file Excel kiểm kê của xưởng (sheet có chữ CCDC).
 * apply=0: xem trước. apply=1: ghi vào danh sách.
 */
export const POST = api(["asset.create"], async ({ req, user }) => {
  const fd = await req.formData().catch(() => null);
  const file = fd?.get("file");
  if (!(file instanceof File)) throw badRequest("Chọn file Excel kiểm kê công cụ dụng cụ");
  if (!/\.xlsx$/i.test(file.name)) throw badRequest("Chỉ nhận file Excel dạng .xlsx");
  if (file.size > 10 * 1024 * 1024) throw badRequest("File quá lớn (tối đa 10 MB)");
  let parsed;
  try {
    parsed = parseToolGrids(await workbookToGrids(Buffer.from(await file.arrayBuffer())));
  } catch (e) {
    throw badRequest((e as Error).message || "Không đọc được file Excel");
  }
  if (!parsed.rows.length) throw badRequest("Không thấy sheet công cụ dụng cụ (tên sheet có chữ CCDC) hoặc sheet không có dòng nào");
  if (fd!.get("apply") === "1") return { ok: true, ...(await applyTools(parsed, user, file.name)) };
  const rows = await previewTools(parsed);
  const bySection: Record<string, { rows: number; qty: number; value: number }> = {};
  for (const r of rows) {
    const s = (r.section ?? "Khác").split(" › ")[0];
    bySection[s] ??= { rows: 0, qty: 0, value: 0 };
    bySection[s].rows++;
    bySection[s].qty += r.quantity;
    bySection[s].value += r.value ?? 0;
  }
  return {
    sheets: parsed.sheets,
    skipped: parsed.skipped,
    mismatched: parsed.mismatched,
    matched: parsed.matched,
    damagedListed: parsed.damagedListed,
    bySection,
    summary: {
      total: rows.length,
      create: rows.filter((r) => r.action === "create").length,
      update: rows.filter((r) => r.action === "update").length,
      quantity: rows.reduce((a, r) => a + r.quantity, 0),
      value: rows.reduce((a, r) => a + (r.value ?? 0), 0),
      damaged: rows.filter((r) => r.status === "DAMAGED").length,
      disposed: rows.filter((r) => r.status === "DISPOSED").length,
      unused: rows.filter((r) => r.status === "UNUSED").length,
      flagged: rows.filter((r) => r.flags.length).length,
    },
    rows,
  };
});
