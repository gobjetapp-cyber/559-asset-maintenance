import { api } from "@/lib/api";
import { prisma } from "@/lib/db";
import { addDays, addMonths, dayOnly } from "@/lib/schedule";

const n = (v: unknown) => Number(v ?? 0);

export const GET = api(["dashboard.view"], async () => {
  const today = dayOnly();
  const soon = addDays(today, 7);
  const y = today.getUTCFullYear();
  const m = today.getUTCMonth();
  const monthStart = new Date(Date.UTC(y, m, 1));
  const yearStart = new Date(Date.UTC(y, 0, 1));
  const from12 = new Date(Date.UTC(y, m - 11, 1));
  const lastYearStart = new Date(Date.UTC(y - 1, 0, 1));

  const [
    statusGroups,
    overdueCount,
    dueSoonCount,
    costMonth,
    repairCostYear,
    costYear,
    openRepairs,
    lowStockRows,
    budgetMonth,
    budgetYear,
  ] = await Promise.all([
    prisma.asset.groupBy({ by: ["status"], _count: true }),
    prisma.maintenanceTask.count({ where: { status: { in: ["PENDING", "IN_PROGRESS"] }, dueDate: { lt: today } } }),
    prisma.maintenanceTask.count({ where: { status: { in: ["PENDING", "IN_PROGRESS"] }, dueDate: { gte: today, lte: soon } } }),
    prisma.maintenanceCost.aggregate({ _sum: { amount: true }, where: { costDate: { gte: monthStart } } }),
    prisma.maintenanceCost.aggregate({ _sum: { amount: true }, where: { costDate: { gte: yearStart }, source: "CORRECTIVE" } }),
    prisma.maintenanceCost.aggregate({ _sum: { amount: true }, where: { costDate: { gte: yearStart } } }),
    prisma.repairRequest.count({ where: { status: { notIn: ["COMPLETED", "CANCELLED"] } } }),
    prisma.$queryRaw<{ id: number; code: string; name: string; unit: string; qty: string; min: string }[]>`
      SELECT id, code, name, unit, quantity_on_hand::text qty, min_quantity::text min
      FROM spare_parts WHERE is_active AND quantity_on_hand <= min_quantity ORDER BY (quantity_on_hand / NULLIF(min_quantity,0)) NULLS FIRST, name LIMIT 20`,
    prisma.budget.findFirst({ where: { year: y, month: m + 1, categoryId: null } }),
    prisma.budget.findFirst({ where: { year: y, month: null, categoryId: null } }),
  ]);

  const byStatus = Object.fromEntries(statusGroups.map((g) => [g.status, g._count]));
  const totalAssets = statusGroups.filter((g) => g.status !== "DISPOSED").reduce((s, g) => s + g._count, 0);

  // Chi phí 12 tháng theo nguồn
  const monthly = await prisma.$queryRaw<{ ym: string; source: string; total: string }[]>`
    SELECT to_char(cost_date, 'YYYY-MM') ym, source::text, SUM(amount)::text total
    FROM maintenance_costs WHERE cost_date >= ${from12} GROUP BY 1, 2 ORDER BY 1`;
  const months: { ym: string; label: string; preventive: number; corrective: number; other: number; total: number }[] = [];
  for (let i = 0; i < 12; i++) {
    const d = addMonths(from12, i);
    const ym = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    months.push({ ym, label: `T${d.getUTCMonth() + 1}/${String(d.getUTCFullYear()).slice(2)}`, preventive: 0, corrective: 0, other: 0, total: 0 });
  }
  for (const r of monthly) {
    const row = months.find((x) => x.ym === r.ym);
    if (!row) continue;
    const v = n(r.total);
    if (r.source === "PREVENTIVE") row.preventive += v;
    else if (r.source === "CORRECTIVE") row.corrective += v;
    else row.other += v;
    row.total += v;
  }

  // So sánh tháng năm nay với năm trước
  const compareRows = await prisma.$queryRaw<{ y: number; m: number; total: string }[]>`
    SELECT EXTRACT(YEAR FROM cost_date)::int y, EXTRACT(MONTH FROM cost_date)::int m, SUM(amount)::text total
    FROM maintenance_costs WHERE cost_date >= ${lastYearStart} GROUP BY 1, 2`;
  const compare = Array.from({ length: 12 }, (_, i) => ({
    label: `T${i + 1}`,
    thisYear: n(compareRows.find((r) => r.y === y && r.m === i + 1)?.total),
    lastYear: n(compareRows.find((r) => r.y === y - 1 && r.m === i + 1)?.total),
  }));

  // Số lần hỏng theo thiết bị (12 tháng)
  const failures = await prisma.$queryRaw<{ code: string; name: string; count: number }[]>`
    SELECT a.code, a.name, COUNT(*)::int count FROM repair_requests r JOIN assets a ON a.id = r.asset_id
    WHERE r.status <> 'CANCELLED' AND r.detected_at >= ${from12}
    GROUP BY a.code, a.name ORDER BY count DESC, a.code LIMIT 10`;

  // Chi phí theo nhóm thiết bị (năm nay)
  const byCategory = await prisma.$queryRaw<{ name: string; total: string }[]>`
    SELECT COALESCE(c.name, 'Chung toàn xưởng') name, SUM(mc.amount)::text total
    FROM maintenance_costs mc LEFT JOIN assets a ON a.id = mc.asset_id LEFT JOIN asset_categories c ON c.id = a.category_id
    WHERE mc.cost_date >= ${yearStart} GROUP BY 1 ORDER BY SUM(mc.amount) DESC`;

  // Danh sách cảnh báo
  const taskSelect = {
    id: true, code: true, dueDate: true, status: true,
    plan: { select: { title: true, remindDaysBefore: true } },
    asset: { select: { id: true, code: true, name: true } },
    assignee: { select: { fullName: true } },
  } as const;
  const [overdueTasks, dueSoonTasks, brokenAssets, pendingRepairs] = await Promise.all([
    prisma.maintenanceTask.findMany({ where: { status: { in: ["PENDING", "IN_PROGRESS"] }, dueDate: { lt: today } }, select: taskSelect, orderBy: { dueDate: "asc" }, take: 15 }),
    prisma.maintenanceTask.findMany({ where: { status: { in: ["PENDING", "IN_PROGRESS"] }, dueDate: { gte: today, lte: soon } }, select: taskSelect, orderBy: { dueDate: "asc" }, take: 15 }),
    prisma.asset.findMany({
      where: { status: "BROKEN" },
      select: { id: true, code: true, name: true, location: { select: { name: true } }, repairs: { where: { status: { notIn: ["COMPLETED", "CANCELLED"] } }, select: { id: true, code: true, status: true, detectedAt: true }, take: 1 } },
      orderBy: { code: "asc" },
    }),
    prisma.repairRequest.findMany({
      where: { status: { notIn: ["COMPLETED", "CANCELLED"] } },
      select: { id: true, code: true, status: true, severity: true, priority: true, detectedAt: true, description: true, asset: { select: { id: true, code: true, name: true } }, technician: { select: { fullName: true } } },
      orderBy: [{ priority: "desc" }, { detectedAt: "asc" }],
      take: 15,
    }),
  ]);

  const monthCost = n(costMonth._sum.amount);
  const yearCost = n(costYear._sum.amount);
  return {
    today,
    stats: {
      totalAssets,
      active: byStatus.ACTIVE ?? 0,
      maintenance: byStatus.MAINTENANCE ?? 0,
      broken: byStatus.BROKEN ?? 0,
      stopped: byStatus.STOPPED ?? 0,
      disposed: byStatus.DISPOSED ?? 0,
      overdue: overdueCount,
      dueSoon: dueSoonCount,
      costMonth: monthCost,
      repairCostYear: n(repairCostYear._sum.amount),
      costYear: yearCost,
      openRepairs,
      lowStock: lowStockRows.length,
      budgetMonth: budgetMonth ? n(budgetMonth.amount) : null,
      budgetYear: budgetYear ? n(budgetYear.amount) : null,
    },
    charts: {
      months,
      compare,
      failures,
      byCategory: byCategory.map((r) => ({ name: r.name, total: n(r.total) })),
      statusRatio: [
        { key: "ACTIVE", value: byStatus.ACTIVE ?? 0 },
        { key: "MAINTENANCE", value: byStatus.MAINTENANCE ?? 0 },
        { key: "BROKEN", value: byStatus.BROKEN ?? 0 },
        { key: "STOPPED", value: byStatus.STOPPED ?? 0 },
      ],
    },
    alerts: { overdueTasks, dueSoonTasks, brokenAssets, pendingRepairs, lowStock: lowStockRows },
  };
});
