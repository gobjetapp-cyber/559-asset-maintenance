import { api, pageParams } from "@/lib/api";
import { prisma } from "@/lib/db";
import { txnInclude, txnWhere } from "@/lib/inventory-query";

// Lịch sử nhập – xuất – kiểm kê
export const GET = api(["part.view"], async ({ req }) => {
  const { skip, take, page, pageSize } = pageParams(req);
  const where = txnWhere(req.nextUrl.searchParams);
  const [total, items, sums] = await Promise.all([
    prisma.inventoryTransaction.count({ where }),
    prisma.inventoryTransaction.findMany({ where, skip, take, orderBy: { createdAt: "desc" }, include: txnInclude }),
    prisma.inventoryTransaction.groupBy({ by: ["type"], where, _sum: { totalAmount: true }, _count: true }),
  ]);
  return { total, page, pageSize, items, sums: Object.fromEntries(sums.map((s) => [s.type, { count: s._count, amount: Number(s._sum.totalAmount ?? 0) }])) };
});
