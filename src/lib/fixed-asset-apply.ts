import "server-only";
import { prisma } from "./db";
import { audit } from "./audit";
import type { CurrentUser } from "./auth";
import { EXTRA_DEPTS, type FixedAssetParse, type FixedAssetRow } from "./fixed-asset-import";
import { norm } from "./staff-import";

const cut = (s: string | null, n: number) => (s ? s.slice(0, n) : null);

/** Ghi chú lưu kèm tài sản: nhóm TSCĐ, bộ phận theo sổ, tình trạng kiểm kê, các điểm cần xem lại */
export function importNote(r: FixedAssetRow) {
  return [
    `Nhóm TSCĐ: ${r.groupName}`,
    r.deptText && `Bộ phận theo sổ TSCĐ: ${r.deptText}`,
    r.area && `Ghi chú sổ TSCĐ: ${r.area}`,
    r.condition && `Tình trạng kiểm kê: ${r.condition}`,
    ...r.flags.map((f) => `Cần xem lại: ${f}`),
  ]
    .filter(Boolean)
    .join("\n")
    .slice(0, 2000);
}
const isImportNote = (s: string | null) => !s || s.startsWith("Nhóm TSCĐ:");

/** So với dữ liệu đang có: máy nào thêm mới, máy nào cập nhật */
export async function previewFixedAssets(p: FixedAssetParse) {
  const existing = await prisma.asset.findMany({ where: { code: { in: p.rows.map((r) => r.code) } }, select: { code: true, status: true } });
  const byCode = new Map(existing.map((a) => [a.code.toUpperCase(), a]));
  return p.rows.map((r) => {
    const cur = byCode.get(r.code);
    return { ...r, action: cur ? ("update" as const) : ("create" as const), currentStatus: cur?.status ?? null };
  });
}

export async function applyFixedAssets(p: FixedAssetParse, user: CurrentUser, fileName: string) {
  const preview = await previewFixedAssets(p);
  return prisma.$transaction(
    async (tx) => {
      // Nhóm thiết bị: tạo nhóm còn thiếu, không đổi tên nhóm đã có
      const cats = new Map((await tx.assetCategory.findMany()).map((c) => [c.code, c.id]));
      let sort = (await tx.assetCategory.aggregate({ _max: { sortOrder: true } }))._max.sortOrder ?? 0;
      for (const r of preview) {
        if (!cats.has(r.categoryCode)) cats.set(r.categoryCode, (await tx.assetCategory.create({ data: { code: r.categoryCode, name: r.categoryName, sortOrder: ++sort } })).id);
      }
      // Bộ phận
      const depts = new Map((await tx.department.findMany()).map((d) => [d.code, d.id]));
      for (const code of new Set(preview.map((r) => r.deptCode).filter((c): c is string => !!c))) {
        if (!depts.has(code)) depts.set(code, (await tx.department.create({ data: { code, name: EXTRA_DEPTS[code] ?? code } })).id);
      }
      // Vị trí: so khớp theo tên (không phân biệt dấu, hoa thường), thiếu thì tạo
      const locRows = await tx.location.findMany();
      const locs = new Map(locRows.map((l) => [norm(l.name), l.id]));
      const usedCodes = new Set(locRows.map((l) => l.code));
      for (const name of new Set(preview.map((r) => r.locationName).filter((n): n is string => !!n))) {
        if (locs.has(norm(name))) continue;
        const base = ("VT-" + norm(name).replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "")).slice(0, 27);
        let code = base;
        for (let i = 2; usedCodes.has(code); i++) code = `${base}-${i}`;
        usedCodes.add(code);
        locs.set(norm(name), (await tx.location.create({ data: { code, name: name.slice(0, 150) } })).id);
      }

      let created = 0, updated = 0;
      for (const r of preview) {
        const book = {
          name: r.name.slice(0, 200),
          serialNumber: cut(r.serial, 150),
          commissionDate: r.date ? new Date(r.date + "T00:00:00Z") : null,
          originalCost: r.amount,
          equipmentType: cut(r.groupName, 150),
        };
        const ids = {
          categoryId: cats.get(r.categoryCode)!,
          departmentId: r.deptCode ? depts.get(r.deptCode) ?? null : null,
          locationId: r.locationName ? locs.get(norm(r.locationName)) ?? null : null,
        };
        if (r.action === "create") {
          const a = await tx.asset.create({
            data: { code: r.code, ...book, ...ids, manufacturer: cut(r.manufacturer, 150), model: cut(r.model, 150), status: r.status, note: importNote(r), createdById: user.id },
          });
          await tx.assetStatusHistory.create({
            data: { assetId: a.id, toStatus: r.status, reason: r.status === "ACTIVE" ? "Nhập từ danh mục TSCĐ" : `Theo kiểm kê TSCĐ: ${r.condition ?? ""}`.slice(0, 1000), refType: "IMPORT", changedById: user.id },
          });
          created++;
        } else {
          // Cập nhật số liệu theo sổ; giữ nguyên tình trạng và những gì đã chỉnh trong phần mềm
          const cur = await tx.asset.findUniqueOrThrow({ where: { code: r.code } });
          await tx.asset.update({
            where: { id: cur.id },
            data: {
              ...book,
              commissionDate: book.commissionDate ?? cur.commissionDate,
              originalCost: book.originalCost ?? cur.originalCost,
              serialNumber: book.serialNumber ?? cur.serialNumber,
              departmentId: cur.departmentId ?? ids.departmentId,
              locationId: cur.locationId ?? ids.locationId,
              manufacturer: cur.manufacturer ?? cut(r.manufacturer, 150),
              model: cur.model ?? cut(r.model, 150),
              note: isImportNote(cur.note) ? importNote(r) : cur.note,
            },
          });
          updated++;
        }
      }
      const summary = { created, updated, total: preview.length };
      await audit(user, "ASSET_IMPORT", "Asset", null, `Nhập danh mục TSCĐ từ “${fileName}”: thêm ${created}, cập nhật ${updated}`, null, summary, tx);
      return summary;
    },
    { timeout: 120_000, maxWait: 20_000 },
  );
}
