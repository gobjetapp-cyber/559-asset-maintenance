import { api, pageParams, parseBody } from "@/lib/api";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { partSchema } from "@/lib/validators";
import { partWhere, LOW_STOCK_SQL } from "@/lib/part-query";
import { stockIn } from "@/lib/inventory";

export const GET = api(["part.view"], async ({ req }) => {
  const sp = req.nextUrl.searchParams;
  const { skip, take, page, pageSize } = pageParams(req);
  const where = partWhere(sp);
  const lowIds = (await prisma.$queryRawUnsafe<{ id: number }[]>(LOW_STOCK_SQL)).map((r) => r.id);
  if (sp.get("low") === "1") where.id = { in: lowIds };
  const sort = sp.get("sort") ?? "code";
  const orderBy = sort === "-value" ? undefined : { [sort.replace("-", "")]: sort.startsWith("-") ? "desc" : "asc" };
  const [total, items, groups, value] = await Promise.all([
    prisma.sparePart.count({ where }),
    prisma.sparePart.findMany({ where, skip, take, orderBy: orderBy as never, include: { supplier: { select: { name: true } }, _count: { select: { assets: true } } } }),
    prisma.sparePart.findMany({ where: { groupName: { not: null } }, distinct: ["groupName"], select: { groupName: true }, orderBy: { groupName: "asc" } }),
    prisma.$queryRaw<{ v: string }[]>`SELECT COALESCE(SUM(quantity_on_hand * unit_price),0)::text v FROM spare_parts WHERE is_active`,
  ]);
  const low = new Set(lowIds);
  return {
    total, page, pageSize,
    items: items.map((p) => ({ ...p, isLow: low.has(p.id) })),
    groups: groups.map((g) => g.groupName),
    lowCount: lowIds.length,
    stockValue: Number(value[0]?.v ?? 0),
  };
});

export const POST = api(["part.manage"], async ({ req, user }) => {
  const d = await parseBody(req, partSchema);
  const { assetIds, openingQuantity, ...rest } = d;
  const part = await prisma.$transaction(async (tx) => {
    const p = await tx.sparePart.create({ data: { ...rest, code: rest.code.toUpperCase(), assets: { create: assetIds.map((assetId) => ({ assetId })) } } });
    if (openingQuantity && openingQuantity > 0)
      await stockIn(tx, { sparePartId: p.id, quantity: openingQuantity, unitPrice: rest.unitPrice, supplierId: rest.supplierId, note: "Tồn đầu kỳ khi khai báo", userId: user.id });
    await audit(user, "PART_CREATE", "SparePart", p.id, `Thêm vật tư ${p.code} – ${p.name}`, null, d, tx);
    return p;
  });
  return { id: part.id };
});
