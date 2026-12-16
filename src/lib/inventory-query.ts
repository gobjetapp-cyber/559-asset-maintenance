import type { Prisma } from "@/generated/prisma/client";

export function txnWhere(sp: URLSearchParams): Prisma.InventoryTransactionWhereInput {
  const where: Prisma.InventoryTransactionWhereInput = {};
  if (sp.get("type")) where.type = sp.get("type") as never;
  if (sp.get("partId")) where.sparePartId = Number(sp.get("partId"));
  if (sp.get("assetId")) where.assetId = Number(sp.get("assetId"));
  const from = sp.get("from"), to = sp.get("to");
  if (from || to)
    where.createdAt = { ...(from ? { gte: new Date(from + "T00:00:00+07:00") } : {}), ...(to ? { lte: new Date(to + "T23:59:59+07:00") } : {}) };
  const q = sp.get("q")?.trim();
  if (q) where.OR = [{ code: { contains: q, mode: "insensitive" } }, { note: { contains: q, mode: "insensitive" } }, { sparePart: { name: { contains: q, mode: "insensitive" } } }, { sparePart: { code: { contains: q, mode: "insensitive" } } }];
  return where;
}

export const txnInclude = {
  sparePart: { select: { id: true, code: true, name: true, unit: true } },
  performedBy: { select: { fullName: true } },
  supplier: { select: { name: true } },
  asset: { select: { id: true, code: true } },
  repairRequest: { select: { id: true, code: true } },
  maintenanceTask: { select: { id: true, code: true } },
} as const;
