import { api } from "@/lib/api";
import { badRequest } from "@/lib/errors";
import { parseFixedAssetGrids, workbookToGrids } from "@/lib/fixed-asset-import";
import { applyFixedAssets, previewFixedAssets } from "@/lib/fixed-asset-apply";

/**
 * Nhập danh mục TSCĐ từ file Excel của xưởng.
 * apply=0: xem trước (không ghi gì). apply=1: thêm máy mới, cập nhật số liệu theo sổ cho máy đã có.
 */
export const POST = api(["asset.create"], async ({ req, user }) => {
  const fd = await req.formData().catch(() => null);
  const file = fd?.get("file");
  if (!(file instanceof File)) throw badRequest("Chọn file Excel danh mục TSCĐ");
  if (!/\.xlsx$/i.test(file.name)) throw badRequest("Chỉ nhận file Excel dạng .xlsx");
  if (file.size > 10 * 1024 * 1024) throw badRequest("File quá lớn (tối đa 10 MB)");
  let parsed;
  try {
    parsed = parseFixedAssetGrids(await workbookToGrids(Buffer.from(await file.arrayBuffer())));
  } catch (e) {
    throw badRequest((e as Error).message || "Không đọc được file Excel");
  }
  if (!parsed.rows.length) throw badRequest("File không có tài sản nào có mã TSCĐ");
  if (fd!.get("apply") === "1") {
    const result = await applyFixedAssets(parsed, user, file.name);
    return { ok: true, ...result };
  }
  const rows = await previewFixedAssets(parsed);
  const byGroup: Record<string, number> = {};
  for (const r of rows) byGroup[r.groupName] = (byGroup[r.groupName] ?? 0) + 1;
  return {
    master: parsed.master,
    compared: parsed.compared,
    skipped: parsed.skipped,
    duplicates: parsed.duplicates,
    byGroup,
    summary: {
      total: rows.length,
      create: rows.filter((r) => r.action === "create").length,
      update: rows.filter((r) => r.action === "update").length,
      notActive: rows.filter((r) => r.status !== "ACTIVE").length,
      flagged: rows.filter((r) => r.flags.length).length,
    },
    rows,
  };
});
