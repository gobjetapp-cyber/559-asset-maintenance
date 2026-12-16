import { api } from "@/lib/api";
import { prisma } from "@/lib/db";
import { badRequest } from "@/lib/errors";
import { dayOnly, isMeterBased, nextCalendarDue } from "@/lib/schedule";
import type { FrequencyKey } from "@/lib/labels";

// Lịch bảo trì: việc thật trong khoảng ngày + các lần dự kiến tiếp theo của kế hoạch theo lịch
export const GET = api(["plan.view", "task.view"], async ({ req }) => {
  const sp = req.nextUrl.searchParams;
  const from = new Date(sp.get("from") ?? "");
  const to = new Date(sp.get("to") ?? "");
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || to < from) throw badRequest("Khoảng ngày không hợp lệ");
  if (to.getTime() - from.getTime() > 120 * 86400000) throw badRequest("Chỉ xem tối đa 120 ngày mỗi lần");
  const assetId = Number(sp.get("assetId")) || undefined;
  const today = dayOnly();

  const tasks = await prisma.maintenanceTask.findMany({
    where: { dueDate: { gte: from, lte: to }, status: { not: "CANCELLED" }, ...(assetId ? { assetId } : {}) },
    include: { asset: { select: { code: true, name: true } }, plan: { select: { title: true } }, assignee: { select: { fullName: true } } },
    orderBy: { dueDate: "asc" },
  });
  const events = tasks.map((t) => ({
    id: `t${t.id}`,
    taskId: t.id,
    date: t.dueDate,
    title: t.plan.title,
    assetCode: t.asset.code,
    assetName: t.asset.name,
    assignee: t.assignee?.fullName ?? null,
    status: t.status as string,
    overdue: (t.status === "PENDING" || t.status === "IN_PROGRESS") && t.dueDate < today,
    projected: false,
  }));

  // Dự kiến các kỳ sau (chưa tạo việc)
  const plans = await prisma.maintenancePlan.findMany({
    where: { status: "APPROVED", nextDueDate: { not: null, lte: to }, ...(assetId ? { assetId } : {}) },
    include: { asset: { select: { code: true, name: true } }, assignee: { select: { fullName: true } } },
  });
  for (const p of plans) {
    const f = p.frequencyType as FrequencyKey;
    if (isMeterBased(f) || !p.nextDueDate) continue;
    let d = nextCalendarDue(f, p.intervalValue, p.nextDueDate < today ? today : p.nextDueDate);
    let guard = 0;
    while (d <= to && guard++ < 200) {
      if (d >= from)
        events.push({
          id: `p${p.id}-${d.toISOString().slice(0, 10)}`, taskId: 0, date: d, title: p.title, assetCode: p.asset.code, assetName: p.asset.name,
          assignee: p.assignee?.fullName ?? null, status: "PROJECTED", overdue: false, projected: true,
        });
      d = nextCalendarDue(f, p.intervalValue, d);
    }
  }
  events.sort((a, b) => a.date.getTime() - b.date.getTime() || a.assetCode.localeCompare(b.assetCode));
  return { today, events };
});
