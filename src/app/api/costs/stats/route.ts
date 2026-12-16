import { api } from "@/lib/api";
import { prisma } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";

// Thống kê chi phí theo năm: từng tháng, theo nguồn, theo loại, theo nhóm thiết bị, top máy, so với ngân sách và năm trước
export const GET = api(["cost.view"], async ({ req }) => {
  const sp = req.nextUrl.searchParams;
  const year = Number(sp.get("year")) || new Date().getFullYear();
  const categoryId = Number(sp.get("categoryId")) || null;
  const from = new Date(Date.UTC(year, 0, 1)), to = new Date(Date.UTC(year, 11, 31));
  const cat = categoryId ? Prisma.sql`AND a.category_id = ${categoryId}` : Prisma.empty;
  const base = Prisma.sql`FROM maintenance_costs c LEFT JOIN assets a ON a.id = c.asset_id WHERE c.cost_date BETWEEN ${from} AND ${to} ${cat}`;

  const [byMonth, byCategory, byGroup, top, prev, budgets, counts] = await Promise.all([
    prisma.$queryRaw<{ m: number; source: string; v: string }[]>`SELECT EXTRACT(MONTH FROM c.cost_date)::int m, c.source::text source, SUM(c.amount)::text v ${base} GROUP BY 1, 2`,
    prisma.$queryRaw<{ k: string; v: string }[]>`SELECT c.category::text k, SUM(c.amount)::text v ${base} GROUP BY 1 ORDER BY 2 DESC`,
    prisma.$queryRaw<{ id: number | null; name: string | null; v: string }[]>`
      SELECT ac.id, ac.name, SUM(c.amount)::text v
      FROM maintenance_costs c LEFT JOIN assets a ON a.id = c.asset_id LEFT JOIN asset_categories ac ON ac.id = a.category_id
      WHERE c.cost_date BETWEEN ${from} AND ${to} ${cat} GROUP BY 1, 2 ORDER BY SUM(c.amount) DESC`,
    prisma.$queryRaw<{ id: number; code: string; name: string; v: string; repairs: string; corrective: string }[]>`
      SELECT a.id, a.code, a.name, SUM(c.amount)::text v, COUNT(DISTINCT c.repair_request_id)::text repairs,
             SUM(CASE WHEN c.source = 'CORRECTIVE' THEN c.amount ELSE 0 END)::text corrective
      FROM maintenance_costs c JOIN assets a ON a.id = c.asset_id
      WHERE c.cost_date BETWEEN ${from} AND ${to} ${cat} GROUP BY 1, 2, 3 ORDER BY SUM(c.amount) DESC LIMIT 10`,
    prisma.$queryRaw<{ m: number; v: string }[]>`
      SELECT EXTRACT(MONTH FROM c.cost_date)::int m, SUM(c.amount)::text v FROM maintenance_costs c LEFT JOIN assets a ON a.id = c.asset_id
      WHERE c.cost_date BETWEEN ${new Date(Date.UTC(year - 1, 0, 1))} AND ${new Date(Date.UTC(year - 1, 11, 31))} ${cat} GROUP BY 1`,
    prisma.budget.findMany({ where: { year, categoryId }, orderBy: [{ month: "asc" }] }),
    prisma.maintenanceCost.groupBy({ by: ["isAuto"], where: { costDate: { gte: from, lte: to }, ...(categoryId ? { asset: { categoryId } } : {}) }, _count: true }),
  ]);

  const months = Array.from({ length: 12 }, (_, i) => {
    const m = i + 1;
    const rows = byMonth.filter((r) => r.m === m);
    const get = (s: string) => Number(rows.find((r) => r.source === s)?.v ?? 0);
    const monthBudget = budgets.find((b) => b.month === m);
    return {
      month: m,
      PREVENTIVE: get("PREVENTIVE"), CORRECTIVE: get("CORRECTIVE"), OTHER: get("OTHER"),
      total: get("PREVENTIVE") + get("CORRECTIVE") + get("OTHER"),
      previous: Number(prev.find((r) => r.m === m)?.v ?? 0),
      budget: monthBudget ? Number(monthBudget.amount) : null,
    };
  });
  const yearTotal = months.reduce((s, m) => s + m.total, 0);
  const yearBudget = budgets.find((b) => b.month === null);
  const now = new Date();
  const vnMonth = Number(now.toLocaleString("en-US", { timeZone: "Asia/Ho_Chi_Minh", month: "numeric" }));
  const vnYear = Number(now.toLocaleString("en-US", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric" }));
  const elapsed = year < vnYear ? 12 : year > vnYear ? 0 : vnMonth;
  return {
    year, categoryId, months,
    total: yearTotal,
    previousTotal: months.reduce((s, m) => s + m.previous, 0),
    budget: yearBudget ? Number(yearBudget.amount) : null,
    // Ước tính cả năm theo tốc độ chi hiện tại
    forecast: elapsed > 0 ? Math.round((yearTotal / elapsed) * 12) : null,
    bySource: { PREVENTIVE: months.reduce((s, m) => s + m.PREVENTIVE, 0), CORRECTIVE: months.reduce((s, m) => s + m.CORRECTIVE, 0), OTHER: months.reduce((s, m) => s + m.OTHER, 0) },
    byCategory: byCategory.map((r) => ({ key: r.k, value: Number(r.v) })),
    byGroup: byGroup.map((r) => ({ id: r.id, name: r.name ?? "Chi phí chung", value: Number(r.v) })),
    top: top.map((r) => ({ id: r.id, code: r.code, name: r.name, value: Number(r.v), repairs: Number(r.repairs), corrective: Number(r.corrective) })),
    entries: Object.fromEntries(counts.map((c) => [c.isAuto ? "auto" : "manual", c._count])),
  };
});
