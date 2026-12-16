import { api, pageParams, parseBody } from "@/lib/api";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { costSchema } from "@/lib/validators";
import { costInclude, costWhere } from "@/lib/cost-query";
import { money } from "@/lib/format";

export const GET = api(["cost.view"], async ({ req }) => {
  const { skip, take, page, pageSize } = pageParams(req);
  const where = costWhere(req.nextUrl.searchParams);
  const [total, items, sum] = await Promise.all([
    prisma.maintenanceCost.count({ where }),
    prisma.maintenanceCost.findMany({ where, skip, take, orderBy: [{ costDate: "desc" }, { id: "desc" }], include: costInclude }),
    prisma.maintenanceCost.aggregate({ where, _sum: { amount: true } }),
  ]);
  return { total, page, pageSize, items, sum: Number(sum._sum.amount ?? 0) };
});

// Ghi chi phí phát sinh ngoài phiếu (thuê ngoài, mua thay thế thiết bị…)
export const POST = api(["cost.manage"], async ({ req, user }) => {
  const d = await parseBody(req, costSchema);
  const c = await prisma.$transaction(async (tx) => {
    const c = await tx.maintenanceCost.create({ data: { ...d, isAuto: false, createdById: user.id } });
    await audit(user, "COST_CREATE", "MaintenanceCost", c.id, `Ghi chi phí ${money(d.amount)}: ${d.description}`, null, d, tx);
    return c;
  });
  return { id: c.id };
});
