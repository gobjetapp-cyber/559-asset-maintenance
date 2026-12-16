import type { Prisma } from "@/generated/prisma/client";
import { ASSET_STATUSES } from "./validators";

/** Điều kiện lọc tài sản dùng chung cho danh sách và xuất Excel */
export function assetWhere(sp: URLSearchParams): Prisma.AssetWhereInput {
  const where: Prisma.AssetWhereInput = {};
  const q = sp.get("q")?.trim();
  if (q) {
    where.OR = [
      { code: { contains: q, mode: "insensitive" } },
      { name: { contains: q, mode: "insensitive" } },
      { serialNumber: { contains: q, mode: "insensitive" } },
      { model: { contains: q, mode: "insensitive" } },
    ];
  }
  const ids = (k: string) => (sp.get(k) ? sp.get(k)!.split(",").map(Number).filter(Number.isInteger) : null);
  const cat = ids("categoryId");
  if (cat?.length) where.categoryId = { in: cat };
  const loc = ids("locationId");
  if (loc?.length) where.locationId = { in: loc };
  const dep = ids("departmentId");
  if (dep?.length) where.departmentId = { in: dep };
  const status = sp.get("status");
  if (status && (ASSET_STATUSES as readonly string[]).includes(status)) where.status = status as never;
  else if (sp.get("includeDisposed") !== "1") where.status = { not: "DISPOSED" };
  return where;
}

const SORTABLE = ["code", "name", "status", "commissionDate", "originalCost", "createdAt"] as const;
export function assetOrder(sp: URLSearchParams): Prisma.AssetOrderByWithRelationInput[] {
  const s = sp.get("sort") ?? "code";
  const desc = s.startsWith("-");
  const key = s.replace(/^-/, "");
  if (key === "category") return [{ category: { name: desc ? "desc" : "asc" } }, { code: "asc" }];
  if (key === "location") return [{ location: { name: desc ? "desc" : "asc" } }, { code: "asc" }];
  if ((SORTABLE as readonly string[]).includes(key)) return [{ [key]: desc ? "desc" : "asc" }];
  return [{ code: "asc" }];
}
