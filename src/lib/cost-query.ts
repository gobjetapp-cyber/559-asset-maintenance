import type { Prisma } from "@/generated/prisma/client";

export function costWhere(sp: URLSearchParams): Prisma.MaintenanceCostWhereInput {
  const where: Prisma.MaintenanceCostWhereInput = {};
  const from = sp.get("from"), to = sp.get("to");
  if (from || to) where.costDate = { ...(from ? { gte: new Date(from + "T00:00:00Z") } : {}), ...(to ? { lte: new Date(to + "T00:00:00Z") } : {}) };
  if (sp.get("assetId")) where.assetId = Number(sp.get("assetId"));
  if (sp.get("categoryId")) where.asset = { categoryId: Number(sp.get("categoryId")) };
  if (sp.get("source")) where.source = sp.get("source") as never;
  if (sp.get("category")) where.category = sp.get("category") as never;
  if (sp.get("manual") === "1") where.isAuto = false;
  const q = sp.get("q")?.trim();
  if (q) where.OR = [{ description: { contains: q, mode: "insensitive" } }, { asset: { code: { contains: q, mode: "insensitive" } } }, { asset: { name: { contains: q, mode: "insensitive" } } }];
  return where;
}

export const costInclude = {
  asset: { select: { id: true, code: true, name: true, category: { select: { name: true } } } },
  repairRequest: { select: { id: true, code: true } },
  maintenanceTask: { select: { id: true, code: true } },
  createdBy: { select: { fullName: true } },
} as const;
