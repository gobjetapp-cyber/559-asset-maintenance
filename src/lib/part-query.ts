import type { Prisma } from "@/generated/prisma/client";

export function partWhere(sp: URLSearchParams): Prisma.SparePartWhereInput {
  const where: Prisma.SparePartWhereInput = {};
  if (sp.get("active") !== "all") where.isActive = sp.get("active") === "0" ? false : true;
  if (sp.get("group")) where.groupName = sp.get("group");
  if (sp.get("supplierId")) where.supplierId = Number(sp.get("supplierId"));
  if (sp.get("assetId")) where.assets = { some: { assetId: Number(sp.get("assetId")) } };
  const q = sp.get("q")?.trim();
  if (q) where.OR = [{ code: { contains: q, mode: "insensitive" } }, { name: { contains: q, mode: "insensitive" } }, { groupName: { contains: q, mode: "insensitive" } }];
  return where;
}

/** Danh sách id vật tư dưới mức tồn tối thiểu (so sánh 2 cột nên dùng SQL) */
export const LOW_STOCK_SQL = `SELECT id FROM spare_parts WHERE is_active AND quantity_on_hand <= min_quantity`;
