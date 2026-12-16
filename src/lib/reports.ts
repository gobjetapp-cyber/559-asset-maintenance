import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "./db";
import { getSettings } from "./settings";
import { dayOnly } from "./schedule";
import { computeKpi, periodDays, pmCompliance, wallToWorkingHours } from "./kpi";
import { badRequest } from "./errors";

export type ReportFilter = { from: Date; to: Date; categoryId: number | null; departmentId: number | null };

const VN_OFFSET = 7 * 3600_000;
const DAY = 86_400_000;
const n = (v: unknown) => Number(v ?? 0);
const round = (v: number, d = 1) => Math.round(v * 10 ** d) / 10 ** d;
const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** Đọc bộ lọc báo cáo từ địa chỉ. Mặc định: từ đầu năm đến hôm nay */
export function parseReportFilter(sp: URLSearchParams): ReportFilter {
  const today = dayOnly();
  const parse = (s: string | null) => {
    if (!s) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw badRequest("Ngày không hợp lệ");
    const d = new Date(s + "T00:00:00Z");
    if (Number.isNaN(d.getTime())) throw badRequest("Ngày không hợp lệ");
    return d;
  };
  const from = parse(sp.get("from")) ?? new Date(Date.UTC(today.getUTCFullYear(), 0, 1));
  const to = parse(sp.get("to")) ?? today;
  if (to < from) throw badRequest("Ngày kết thúc phải sau ngày bắt đầu");
  if (to.getTime() - from.getTime() > 3 * 366 * DAY) throw badRequest("Chỉ xem được tối đa 3 năm mỗi lần");
  return { from, to, categoryId: Number(sp.get("categoryId")) || null, departmentId: Number(sp.get("departmentId")) || null };
}

/** Ngày giờ thật (UTC) của 00:00 giờ Việt Nam ngày d */
const vnStart = (d: Date) => new Date(d.getTime() - VN_OFFSET);
/** Ngày theo giờ Việt Nam của một thời điểm, dạng UTC 00:00 */
const vnDay = (t: Date) => {
  const x = new Date(t.getTime() + VN_OFFSET);
  return new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate()));
};
const overlapMinutes = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, (Math.min(a1, b1) - Math.max(a0, b0)) / 60000);

export async function buildReport(f: ReportFilter) {
  const settings = await getSettings();
  const hpd = settings.hours_per_day;
  const today = dayOnly();
  const now = Date.now();
  const fromTs = vnStart(f.from);
  const toTs = vnStart(new Date(f.to.getTime() + DAY)); // hết ngày "to"
  const winEnd = Math.min(toTs.getTime(), now);
  const days = periodDays(f.from, f.to, today);

  const assetScope: Prisma.AssetWhereInput = {
    ...(f.categoryId ? { categoryId: f.categoryId } : {}),
    ...(f.departmentId ? { departmentId: f.departmentId } : {}),
  };
  const scoped = f.categoryId || f.departmentId;

  const [assets, repairs, tasksDue, overdueOpen, costs, materials, categories] = await Promise.all([
    prisma.asset.findMany({
      where: { ...assetScope, OR: [{ status: { not: "DISPOSED" } }, { disposedAt: { gte: fromTs } }] },
      select: { id: true, code: true, name: true, status: true, category: { select: { id: true, name: true } }, department: { select: { name: true } }, location: { select: { name: true } } },
      orderBy: { code: "asc" },
    }),
    prisma.repairRequest.findMany({
      where: {
        asset: assetScope,
        status: { not: "CANCELLED" },
        OR: [
          { detectedAt: { gte: fromTs, lt: toTs } },
          { record: { finishedAt: { gte: fromTs, lt: toTs } } },
          { status: { not: "COMPLETED" }, detectedAt: { lt: toTs } },
        ],
      },
      include: {
        record: true,
        asset: { select: { id: true, code: true, name: true, category: { select: { name: true } } } },
        technician: { select: { fullName: true } },
      },
      orderBy: { detectedAt: "asc" },
    }),
    prisma.maintenanceTask.findMany({
      where: { asset: assetScope, status: { not: "CANCELLED" }, dueDate: { gte: f.from, lte: f.to < today ? f.to : today } },
      include: {
        plan: { select: { title: true } },
        asset: { select: { id: true, code: true, name: true, category: { select: { id: true, name: true } } } },
        assignee: { select: { fullName: true } },
      },
      orderBy: { dueDate: "asc" },
    }),
    prisma.maintenanceTask.findMany({
      where: { asset: assetScope, status: { in: ["PENDING", "IN_PROGRESS"] }, dueDate: { lt: today } },
      include: { plan: { select: { title: true } }, asset: { select: { id: true, code: true, name: true } }, assignee: { select: { fullName: true } } },
      orderBy: { dueDate: "asc" },
    }),
    prisma.maintenanceCost.findMany({
      where: { costDate: { gte: f.from, lte: f.to }, ...(scoped ? { asset: assetScope } : {}) },
      select: { amount: true, costDate: true, source: true, category: true, assetId: true, asset: { select: { category: { select: { name: true } } } } },
    }),
    prisma.maintenanceMaterial.findMany({
      where: { createdAt: { gte: fromTs, lt: toTs }, asset: assetScope },
      select: { quantity: true, totalCost: true, repairRequestId: true, maintenanceTaskId: true, sparePart: { select: { id: true, code: true, name: true, unit: true, groupName: true } } },
    }),
    prisma.assetCategory.findMany({ select: { id: true, name: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
  ]);

  // ── Từng máy: hỏng, dừng máy, sửa ─────────────────────────
  type Row = { failures: number; downMin: number; repairMin: number; repairsDone: number; cost: number; preventive: number; corrective: number };
  const per = new Map<number, Row>();
  const row = (id: number) => {
    let r = per.get(id);
    if (!r) per.set(id, (r = { failures: 0, downMin: 0, repairMin: 0, repairsDone: 0, cost: 0, preventive: 0, corrective: 0 }));
    return r;
  };

  const repairList: {
    id: number; code: string; detectedAt: Date; asset: string; assetName: string; group: string; severity: string; status: string; cause: string | null;
    causeText: string | null; technician: string | null; finishedAt: Date | null; downtimeHours: number; repairHours: number | null; cost: number; inPeriod: boolean;
  }[] = [];
  const causeMap = new Map<string, { count: number; downMin: number; cost: number }>();

  for (const r of repairs) {
    const detected = r.detectedAt.getTime();
    const inPeriod = detected >= fromTs.getTime() && detected < toTs.getTime();
    const rec = r.record;
    const finished = r.status === "COMPLETED" && rec?.finishedAt ? rec.finishedAt.getTime() : null;
    // Thời gian dừng máy nằm trong kỳ (theo đồng hồ)
    let downWall = 0;
    if (r.machineStopped) {
      const end = finished != null ? (rec?.downtimeMinutes != null ? detected + rec.downtimeMinutes * 60000 : finished) : now;
      downWall = overlapMinutes(detected, end, fromTs.getTime(), winEnd);
    }
    const a = row(r.assetId);
    a.downMin += downWall;
    if (inPeriod) a.failures++;
    const doneInPeriod = finished != null && finished >= fromTs.getTime() && finished < toTs.getTime();
    if (doneInPeriod && rec?.repairMinutes) {
      a.repairsDone++;
      a.repairMin += rec.repairMinutes;
    }
    const cost = rec ? n(rec.laborCost) + n(rec.materialCost) + n(rec.outsourceCost) : 0;
    if (inPeriod) {
      const key = rec?.causeCategory ?? "UNKNOWN";
      const c = causeMap.get(key) ?? { count: 0, downMin: 0, cost: 0 };
      c.count++;
      c.downMin += downWall;
      c.cost += cost;
      causeMap.set(key, c);
    }
    if (inPeriod || downWall > 0) {
      repairList.push({
        id: r.id, code: r.code, detectedAt: r.detectedAt, asset: r.asset.code, assetName: r.asset.name, group: r.asset.category.name, severity: r.severity, status: r.status,
        cause: rec?.causeCategory ?? null, causeText: rec?.cause ?? null, technician: r.technician?.fullName ?? null, finishedAt: rec?.finishedAt ?? null,
        downtimeHours: round(wallToWorkingHours(downWall, hpd)), repairHours: rec?.repairMinutes ? round(rec.repairMinutes / 60) : null, cost, inPeriod,
      });
    }
  }

  // ── Chi phí ───────────────────────────────────────────────
  const bySource: Record<string, number> = { PREVENTIVE: 0, CORRECTIVE: 0, OTHER: 0 };
  const byType: Record<string, number> = {};
  const byMonth = new Map<string, { PREVENTIVE: number; CORRECTIVE: number; OTHER: number; total: number }>();
  const byGroup = new Map<string, number>();
  let totalCost = 0;
  for (const c of costs) {
    const v = n(c.amount);
    totalCost += v;
    bySource[c.source] = (bySource[c.source] ?? 0) + v;
    byType[c.category] = (byType[c.category] ?? 0) + v;
    const ym = ymd(c.costDate).slice(0, 7);
    const m = byMonth.get(ym) ?? { PREVENTIVE: 0, CORRECTIVE: 0, OTHER: 0, total: 0 };
    m[c.source as "PREVENTIVE" | "CORRECTIVE" | "OTHER"] += v;
    m.total += v;
    byMonth.set(ym, m);
    const g = c.asset?.category.name ?? "Chi phí chung toàn xưởng";
    byGroup.set(g, (byGroup.get(g) ?? 0) + v);
    if (c.assetId) {
      const a = row(c.assetId);
      a.cost += v;
      if (c.source === "PREVENTIVE") a.preventive += v;
      if (c.source === "CORRECTIVE") a.corrective += v;
    }
  }
  const months: { ym: string; label: string; PREVENTIVE: number; CORRECTIVE: number; OTHER: number; total: number }[] = [];
  for (let d = new Date(Date.UTC(f.from.getUTCFullYear(), f.from.getUTCMonth(), 1)); d <= f.to; d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))) {
    const ym = ymd(d).slice(0, 7);
    const m = byMonth.get(ym) ?? { PREVENTIVE: 0, CORRECTIVE: 0, OTHER: 0, total: 0 };
    months.push({ ym, label: `T${d.getUTCMonth() + 1}/${String(d.getUTCFullYear()).slice(2)}`, ...m });
  }

  // ── Bảo trì định kỳ ───────────────────────────────────────
  type PmRow = { due: number; onTime: number; late: number; skipped: number; open: number };
  const pm: PmRow = { due: 0, onTime: 0, late: 0, skipped: 0, open: 0 };
  const pmByGroup = new Map<string, PmRow>();
  const taskList = tasksDue.map((t) => {
    const g = pmByGroup.get(t.asset.category.name) ?? { due: 0, onTime: 0, late: 0, skipped: 0, open: 0 };
    let result: "onTime" | "late" | "skipped" | "open";
    if (t.status === "COMPLETED" && t.completedAt) result = vnDay(t.completedAt) <= t.dueDate ? "onTime" : "late";
    else if (t.status === "SKIPPED") result = "skipped";
    else result = "open";
    for (const x of [pm, g]) {
      x.due++;
      x[result]++;
    }
    pmByGroup.set(t.asset.category.name, g);
    return {
      id: t.id, code: t.code, dueDate: t.dueDate, completedAt: t.completedAt, status: t.status, result, title: t.plan.title,
      asset: t.asset.code, assetName: t.asset.name, group: t.asset.category.name, assignee: t.assignee?.fullName ?? null,
    };
  });

  // ── Vật tư đã dùng ────────────────────────────────────────
  const matMap = new Map<number, { code: string; name: string; unit: string; group: string; qty: number; value: number; uses: number; forRepair: number; forPm: number }>();
  for (const m of materials) {
    const p = m.sparePart;
    const x = matMap.get(p.id) ?? { code: p.code, name: p.name, unit: p.unit, group: p.groupName ?? "", qty: 0, value: 0, uses: 0, forRepair: 0, forPm: 0 };
    x.qty += n(m.quantity);
    x.value += n(m.totalCost);
    x.uses++;
    if (m.repairRequestId) x.forRepair += n(m.totalCost);
    if (m.maintenanceTaskId) x.forPm += n(m.totalCost);
    matMap.set(p.id, x);
  }
  const materialList = [...matMap.values()].map((x) => ({ ...x, qty: round(x.qty, 2) })).sort((a, b) => b.value - a.value);

  // ── Hiệu suất từng máy ────────────────────────────────────
  const plannedPerAsset = days * hpd;
  const assetRows = assets.map((a) => {
    const r = per.get(a.id) ?? { failures: 0, downMin: 0, repairMin: 0, repairsDone: 0, cost: 0, preventive: 0, corrective: 0 };
    const downtimeHours = wallToWorkingHours(r.downMin, hpd);
    const k = computeKpi({ plannedHours: plannedPerAsset, downtimeHours, failures: r.failures, repairMinutes: r.repairMin, repairsDone: r.repairsDone });
    return {
      id: a.id, code: a.code, name: a.name, group: a.category.name, department: a.department?.name ?? null, location: a.location?.name ?? null, status: a.status,
      failures: r.failures, downtimeHours: round(downtimeHours), repairsDone: r.repairsDone, cost: r.cost, preventive: r.preventive, corrective: r.corrective, ...k,
    };
  });

  const sum = (k: "failures" | "downtimeHours" | "repairsDone" | "cost") => assetRows.reduce((s, r) => s + r[k], 0);
  const repairMinTotal = [...per.values()].reduce((s, r) => s + r.repairMin, 0);
  const overall = computeKpi({
    plannedHours: plannedPerAsset * assetRows.length,
    downtimeHours: sum("downtimeHours"),
    failures: sum("failures"),
    repairMinutes: repairMinTotal,
    repairsDone: sum("repairsDone"),
  });
  const activeCount = assetRows.filter((a) => a.status !== "DISPOSED").length;

  // ── Tổng hợp tài sản theo nhóm và tình trạng ───────────────
  const statusKeys = ["ACTIVE", "MAINTENANCE", "BROKEN", "STOPPED", "DISPOSED"] as const;
  const groupSummary = categories
    .map((c) => {
      const list = assetRows.filter((a) => a.group === c.name);
      const counts = Object.fromEntries(statusKeys.map((s) => [s, list.filter((a) => a.status === s).length])) as Record<(typeof statusKeys)[number], number>;
      const cost = list.reduce((s, a) => s + a.cost, 0);
      const g = pmByGroup.get(c.name);
      return { id: c.id, name: c.name, total: list.length, ...counts, failures: list.reduce((s, a) => s + a.failures, 0), downtimeHours: round(list.reduce((s, a) => s + a.downtimeHours, 0)), cost, pmCompliance: g ? pmCompliance(g.due, g.onTime) : null };
    })
    .filter((g) => g.total > 0);
  const statusTotals = Object.fromEntries(statusKeys.map((s) => [s, assetRows.filter((a) => a.status === s).length])) as Record<(typeof statusKeys)[number], number>;

  return {
    filter: { from: ymd(f.from), to: ymd(f.to), categoryId: f.categoryId, departmentId: f.departmentId },
    basis: { days, hoursPerDay: hpd, assets: assetRows.length },
    kpi: {
      mtbf: overall.mtbf,
      mttr: overall.mttr,
      availability: overall.availability,
      pmCompliance: pmCompliance(pm.due, pm.onTime),
      costPerAsset: activeCount > 0 ? Math.round(totalCost / activeCount) : null,
      failures: sum("failures"),
      downtimeHours: round(sum("downtimeHours")),
      repairsDone: sum("repairsDone"),
      totalCost,
    },
    statusTotals,
    groupSummary,
    brokenAssets: assetRows.filter((a) => a.status === "BROKEN" || a.status === "STOPPED").map((a) => ({ id: a.id, code: a.code, name: a.name, group: a.group, status: a.status, location: a.location })),
    maintenance: {
      ...pm,
      byGroup: [...pmByGroup.entries()].map(([name, g]) => ({ name, ...g, compliance: pmCompliance(g.due, g.onTime) })).sort((a, b) => a.name.localeCompare(b.name, "vi")),
      tasks: taskList,
    },
    overdue: overdueOpen.map((t) => ({
      id: t.id, code: t.code, dueDate: t.dueDate, status: t.status, title: t.plan.title, asset: t.asset.code, assetName: t.asset.name, assignee: t.assignee?.fullName ?? null,
      daysLate: Math.round((today.getTime() - t.dueDate.getTime()) / DAY),
    })),
    repairs: repairList.sort((a, b) => b.detectedAt.getTime() - a.detectedAt.getTime()),
    causes: [...causeMap.entries()].map(([key, c]) => ({ key, count: c.count, downtimeHours: round(wallToWorkingHours(c.downMin, hpd)), cost: c.cost })).sort((a, b) => b.count - a.count),
    costs: { total: totalCost, bySource, byType: Object.entries(byType).map(([key, value]) => ({ key, value })).sort((a, b) => b.value - a.value), months, byGroup: [...byGroup.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value) },
    materials: materialList,
    assets: assetRows,
  };
}

export type Report = Awaited<ReturnType<typeof buildReport>>;
