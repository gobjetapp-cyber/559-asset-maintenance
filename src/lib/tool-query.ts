import type { Prisma } from "@/generated/prisma/client";

export const TOOL_STATUSES = ["IN_USE", "UNUSED", "DAMAGED", "DISPOSED"] as const;

/** Bộ lọc danh sách CCDC: q, section, usedBy, status, review=1, damaged=1 */
export function toolWhere(sp: URLSearchParams): Prisma.ToolWhereInput {
  const and: Prisma.ToolWhereInput[] = [];
  const q = sp.get("q")?.trim();
  if (q)
    and.push({
      OR: [
        { code: { contains: q, mode: "insensitive" } },
        { name: { contains: q, mode: "insensitive" } },
        { location: { contains: q, mode: "insensitive" } },
        { groupCode: { contains: q, mode: "insensitive" } },
      ],
    });
  const section = sp.get("section");
  if (section) and.push({ OR: [{ section }, { section: { startsWith: `${section} › ` } }] });
  const usedBy = sp.get("usedBy");
  if (usedBy) and.push({ usedBy });
  const status = sp.get("status");
  if (status && (TOOL_STATUSES as readonly string[]).includes(status)) and.push({ status: status as (typeof TOOL_STATUSES)[number] });
  if (sp.get("review") === "1") and.push({ needsReview: { not: null } });
  if (sp.get("damaged") === "1") and.push({ damagedQty: { gt: 0 } });
  return and.length ? { AND: and } : {};
}
