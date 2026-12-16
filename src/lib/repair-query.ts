import type { Prisma } from "@/generated/prisma/client";

export function repairWhere(sp: URLSearchParams, userId?: number): Prisma.RepairRequestWhereInput {
  const where: Prisma.RepairRequestWhereInput = {};
  const status = sp.get("status");
  if (status === "open") where.status = { notIn: ["COMPLETED", "CANCELLED"] };
  else if (status) where.status = status as never;
  if (sp.get("assetId")) where.assetId = Number(sp.get("assetId"));
  if (sp.get("severity")) where.severity = sp.get("severity") as never;
  if (sp.get("categoryId")) where.asset = { categoryId: Number(sp.get("categoryId")) };
  if (sp.get("departmentId")) where.departmentId = Number(sp.get("departmentId"));
  if (sp.get("mine") === "1" && userId) {
    const uid = userId;
    where.OR = [{ technicianId: uid }, { reporterId: uid }];
  }
  const from = sp.get("from");
  const to = sp.get("to");
  if (from || to)
    where.detectedAt = {
      ...(from ? { gte: new Date(from + "T00:00:00+07:00") } : {}),
      ...(to ? { lte: new Date(to + "T23:59:59+07:00") } : {}),
    };
  const q = sp.get("q")?.trim();
  if (q)
    where.AND = [
      {
        OR: [
          { code: { contains: q, mode: "insensitive" } },
          { description: { contains: q, mode: "insensitive" } },
          { asset: { code: { contains: q, mode: "insensitive" } } },
          { asset: { name: { contains: q, mode: "insensitive" } } },
        ],
      },
    ];
  return where;
}
