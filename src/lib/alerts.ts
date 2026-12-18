import "server-only";
import { prisma } from "./db";
import { addDays, dayOnly, nextMeterDue } from "./schedule";
import { getSettings } from "./settings";
import type { PermissionCode } from "./permissions";
import { mailForNotification } from "./mail";
import { sendPush } from "./push";

/** Danh sách người dùng đang hoạt động có quyền nào đó */
export async function usersWithPerm(...perms: PermissionCode[]) {
  const rows = await prisma.user.findMany({
    where: { isActive: true, role: { permissions: { some: { permission: { code: { in: perms } } } } } },
    select: { id: true },
  });
  return rows.map((r) => r.id);
}

/** Gửi thông báo trong ứng dụng (bỏ qua trùng theo dedupeKey) */
export async function notify(userIds: number[], n: { type: string; title: string; message?: string; link?: string; dedupeKey?: string }) {
  let ids = Array.from(new Set(userIds));
  if (!ids.length) return;
  // Cảnh báo lặp lại (cùng dedupeKey) chỉ báo một lần cho mỗi người
  if (n.dedupeKey) {
    const had = await prisma.notification.findMany({ where: { userId: { in: ids }, dedupeKey: n.dedupeKey }, select: { userId: true } });
    const seen = new Set(had.map((h) => h.userId));
    ids = ids.filter((id) => !seen.has(id));
    if (!ids.length) return;
  }
  await prisma.notification.createMany({
    data: ids.map((userId) => ({ userId, ...n })),
    skipDuplicates: true,
  });
  // Thông báo quan trọng (phiếu sửa chữa, kế hoạch) gửi thêm mail ngay; chạy nền, lỗi mail không làm hỏng thao tác
  void mailForNotification(ids, n);
  // Đẩy ra màn hình điện thoại / máy tính đã bật nhận thông báo
  void sendPush(ids, { title: n.title, body: n.message, link: n.link, tag: n.dedupeKey });
}

let lastRun = 0;
let running: Promise<void> | null = null;

/** Quét cảnh báo: sắp đến hạn, quá hạn, tồn kho thấp, vượt ngân sách; cập nhật dự báo theo giờ chạy */
export async function runAlerts(force = false) {
  if (!force && Date.now() - lastRun < 10 * 60_000) return;
  if (running) return running;
  lastRun = Date.now();
  running = doRun().finally(() => {
    running = null;
  });
  return running;
}

async function doRun() {
  const today = dayOnly();
  const settings = await getSettings();
  const managers = await usersWithPerm("plan.approve");

  // 1) Kế hoạch theo giờ chạy / số mẻ: cập nhật ngày dự kiến theo số máy hiện tại
  const meterPlans = await prisma.maintenancePlan.findMany({
    where: { status: "APPROVED", frequencyType: { in: ["RUNNING_HOURS", "CYCLES"] } },
    include: { asset: { select: { runningHours: true, operationCycles: true } }, tasks: { where: { status: { in: ["PENDING", "IN_PROGRESS"] } }, take: 1 } },
  });
  for (const p of meterPlans) {
    const isHours = p.frequencyType === "RUNNING_HOURS";
    const current = isHours ? Number(p.asset.runningHours) : p.asset.operationCycles;
    const last = p.lastDoneMeter != null ? Number(p.lastDoneMeter) : Number(p.nextDueMeter ?? p.intervalValue) - p.intervalValue;
    const { dueMeter, dueDate } = nextMeterDue({ lastMeter: last, interval: p.intervalValue, currentMeter: current, perDay: isHours ? settings.hours_per_day : settings.cycles_per_day, today });
    const task = p.tasks[0];
    if (task && task.status === "PENDING") {
      // Đã đủ giờ chạy → đến hạn ngay hôm nay
      const newDue = current >= dueMeter ? (task.dueDate < today ? task.dueDate : today) : dueDate;
      if (newDue.getTime() !== task.dueDate.getTime()) {
        await prisma.maintenanceTask.update({ where: { id: task.id }, data: { dueDate: newDue, dueMeter } });
        await prisma.maintenancePlan.update({ where: { id: p.id }, data: { nextDueDate: newDue, nextDueMeter: dueMeter } });
      }
    }
  }

  // 2) Việc sắp đến hạn / quá hạn
  const openTasks = await prisma.maintenanceTask.findMany({
    where: { status: { in: ["PENDING", "IN_PROGRESS"] }, dueDate: { lte: addDays(today, 30) } },
    include: { plan: { select: { title: true, remindDaysBefore: true } }, asset: { select: { code: true, name: true } } },
  });
  for (const t of openTasks) {
    const overdue = t.dueDate < today;
    const soon = !overdue && t.dueDate <= addDays(today, t.plan.remindDaysBefore);
    if (!overdue && !soon) continue;
    const to = [...managers, ...(t.assigneeId ? [t.assigneeId] : [])];
    const d = t.dueDate.toISOString().slice(0, 10).split("-").reverse().join("/");
    await notify(to, {
      type: overdue ? "TASK_OVERDUE" : "TASK_DUE",
      title: overdue ? `Quá hạn bảo trì: ${t.asset.code}` : `Sắp đến hạn bảo trì: ${t.asset.code}`,
      message: `${t.plan.title} – hạn ${d}`,
      link: `/viec-bao-tri/${t.id}`,
      dedupeKey: `${overdue ? "task-overdue" : "task-due"}-${t.id}-${t.dueDate.toISOString().slice(0, 10)}`,
    });
  }

  // 3) Tồn kho thấp (báo lại sau mỗi lần xuất/nhập mà vẫn thấp)
  const low = await prisma.$queryRaw<{ id: number; code: string; name: string; qty: string; unit: string; last: number | null }[]>`
    SELECT p.id, p.code, p.name, p.quantity_on_hand::text qty, p.unit,
      (SELECT MAX(t.id) FROM inventory_transactions t WHERE t.spare_part_id = p.id) last
    FROM spare_parts p WHERE p.is_active AND p.quantity_on_hand <= p.min_quantity`;
  if (low.length) {
    const stockUsers = await usersWithPerm("stock.in", "part.manage");
    for (const p of low)
      await notify(stockUsers, {
        type: "LOW_STOCK",
        title: `Vật tư sắp hết: ${p.name}`,
        message: `Còn ${Number(p.qty).toLocaleString("vi-VN")} ${p.unit}`,
        link: `/vat-tu/${p.id}`,
        dedupeKey: `stock-${p.id}-${p.last ?? 0}`,
      });
  }

  // 4) Vượt ngân sách tháng
  const y = today.getUTCFullYear();
  const m = today.getUTCMonth() + 1;
  const budget = await prisma.budget.findFirst({ where: { year: y, month: m, categoryId: null } });
  if (budget) {
    const spent = await prisma.maintenanceCost.aggregate({
      _sum: { amount: true },
      where: { costDate: { gte: new Date(Date.UTC(y, m - 1, 1)), lt: new Date(Date.UTC(y, m, 1)) } },
    });
    if (Number(spent._sum.amount ?? 0) > Number(budget.amount)) {
      await notify(await usersWithPerm("budget.manage", "cost.view"), {
        type: "BUDGET",
        title: `Chi phí tháng ${m}/${y} đã vượt ngân sách`,
        message: `Đã chi ${Number(spent._sum.amount).toLocaleString("vi-VN")} đ / ngân sách ${Number(budget.amount).toLocaleString("vi-VN")} đ`,
        link: "/chi-phi",
        dedupeKey: `budget-${y}-${m}`,
      });
    }
  }
}
