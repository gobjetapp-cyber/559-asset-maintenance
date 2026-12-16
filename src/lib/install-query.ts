import type { Prisma } from "@/generated/prisma/client";

/** Lọc danh sách lần lắp linh kiện theo tham số trên đường dẫn */
export function installWhere(sp: URLSearchParams): Prisma.PartInstallationWhereInput {
  const where: Prisma.PartInstallationWhereInput = {};
  if (sp.get("sparePartId")) where.sparePartId = Number(sp.get("sparePartId"));
  if (sp.get("assetId")) where.assetId = Number(sp.get("assetId"));
  const state = sp.get("state") ?? "open";
  if (state === "open") where.removedAt = null;
  if (state === "removed") where.removedAt = { not: null };
  const q = sp.get("q")?.trim();
  if (q)
    where.OR = [
      { sparePart: { code: { contains: q, mode: "insensitive" } } },
      { sparePart: { name: { contains: q, mode: "insensitive" } } },
      { asset: { code: { contains: q, mode: "insensitive" } } },
      { asset: { name: { contains: q, mode: "insensitive" } } },
    ];
  return where;
}
