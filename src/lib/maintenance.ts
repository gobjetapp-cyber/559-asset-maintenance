import "server-only";
import type { Tx } from "./db";
import type { MaintenancePlan } from "@/generated/prisma/client";
import { nextMonthlyCode } from "./codes";
import { badRequest, conflict, forbidden, notFound } from "./errors";
import { addDays, dayOnly, isMeterBased, nextCalendarDue, nextMeterDue } from "./schedule";
import { getSettings } from "./settings";
import { setAssetStatus, settleAssetStatus } from "./asset-status";
import { can, type CurrentUser } from "./auth";
import type { FrequencyKey } from "./labels";

const n = (v: unknown) => Number(v ?? 0);

/** Tạo việc bảo trì cho lần đến hạn tiếp theo của kế hoạch (nếu chưa có việc đang mở) */
export async function ensureOpenTask(tx: Tx, plan: MaintenancePlan) {
  if (plan.status !== "APPROVED" || !plan.nextDueDate) return null;
  const open = await tx.maintenanceTask.findFirst({ where: { planId: plan.id, status: { in: ["PENDING", "IN_PROGRESS"] } } });
  if (open) return open;
  return tx.maintenanceTask.create({
    data: {
      code: await nextMonthlyCode(tx, "BT", plan.nextDueDate),
      planId: plan.id,
      assetId: plan.assetId,
      dueDate: plan.nextDueDate,
      dueMeter: plan.nextDueMeter,
      assigneeId: plan.assigneeId,
    },
  });
}

/** Tính lần đến hạn đầu tiên khi duyệt kế hoạch */
export async function initialDue(tx: Tx, plan: MaintenancePlan) {
  const freq = plan.frequencyType as FrequencyKey;
  if (!isMeterBased(freq)) return { nextDueDate: plan.nextDueDate ?? plan.startDate, nextDueMeter: null };
  const asset = await tx.asset.findUniqueOrThrow({ where: { id: plan.assetId } });
  const s = await getSettings();
  const isHours = freq === "RUNNING_HOURS";
  const current = isHours ? n(asset.runningHours) : asset.operationCycles;
  const last = plan.lastDoneMeter != null ? n(plan.lastDoneMeter) : current;
  const r = nextMeterDue({ lastMeter: last, interval: plan.intervalValue, currentMeter: current, perDay: isHours ? s.hours_per_day : s.cycles_per_day, today: dayOnly() });
  return { nextDueDate: r.dueDate, nextDueMeter: r.dueMeter, lastDoneMeter: last };
}

/** Bắt đầu làm: tạo phiếu kết quả + sao checklist của kế hoạch, máy chuyển "Đang bảo trì" */
export async function startTask(tx: Tx, taskId: number, user: CurrentUser) {
  const task = await tx.maintenanceTask.findUnique({ where: { id: taskId }, include: { plan: { include: { checklist: { orderBy: { sortOrder: "asc" } } } }, record: true } });
  if (!task) throw notFound("Việc bảo trì");
  if (task.status === "IN_PROGRESS") return task;
  if (task.status !== "PENDING") throw conflict("Việc này đã kết thúc, không bắt đầu lại được");
  const asset = await tx.asset.findUniqueOrThrow({ where: { id: task.assetId } });
  if (asset.status === "DISPOSED" || asset.status === "STOPPED") throw conflict("Máy đang ngừng hoạt động / đã thanh lý");
  await tx.maintenanceTask.update({ where: { id: taskId }, data: { status: "IN_PROGRESS", startedAt: new Date(), assigneeId: task.assigneeId ?? user.id } });
  if (!task.record) {
    await tx.maintenanceRecord.create({
      data: {
        taskId,
        assetId: task.assetId,
        performedById: user.id,
        items: {
          create: task.plan.checklist.map((c) => ({ sortOrder: c.sortOrder, content: c.content, standard: c.standard, isRequired: c.isRequired })),
        },
      },
    });
  }
  if (asset.status === "ACTIVE") await setAssetStatus(tx, task.assetId, "MAINTENANCE", `Bắt đầu bảo trì ${task.code}`, "MAINTENANCE", taskId, user.id);
  return task;
}

export type CompleteInput = {
  result: "GOOD" | "NEEDS_REPAIR";
  summary: string | null;
  laborCost: number | null;
  outsourceCost: number | null;
  meterHours: number | null;
  meterCycles: number | null;
  exceptionReason: string | null;
  createRepair: boolean;
};

/** Hoàn thành bảo trì: kiểm checklist, chốt chi phí, tạo lịch tiếp theo, trả tình trạng máy */
export async function completeTask(tx: Tx, taskId: number, user: CurrentUser, input: CompleteInput) {
  const task = await tx.maintenanceTask.findUnique({
    where: { id: taskId },
    include: { plan: true, record: { include: { items: true } }, asset: true },
  });
  if (!task) throw notFound("Việc bảo trì");
  if (task.status !== "IN_PROGRESS" || !task.record) throw conflict("Hãy bấm “Bắt đầu” và làm checklist trước khi hoàn thành");
  const missing = task.record.items.filter((i) => i.isRequired && i.result === "PENDING");
  let exceptionReason: string | null = null;
  if (missing.length) {
    if (!input.exceptionReason) {
      throw badRequest(`Còn ${missing.length} mục bắt buộc chưa kiểm: ${missing.map((m) => m.content).slice(0, 5).join(", ")}`, { missing: missing.map((m) => m.id) });
    }
    if (!can(user, "task.exception")) throw forbidden();
    exceptionReason = input.exceptionReason;
  }
  const s = await getSettings();
  const finishedAt = new Date();
  const startedAt = task.record.startedAt;
  const minutes = Math.max(1, Math.round((finishedAt.getTime() - startedAt.getTime()) / 60000));
  const laborCost = input.laborCost ?? Math.round(((minutes / 60) * s.labor_rate) / 1000) * 1000;
  const outsourceCost = input.outsourceCost ?? 0;
  const mats = await tx.maintenanceMaterial.aggregate({ where: { maintenanceTaskId: taskId }, _sum: { totalCost: true } });
  const materialCost = n(mats._sum.totalCost);

  // Số máy lúc bảo trì (nếu nhập) → cập nhật đồng hồ máy
  if (input.meterHours != null || input.meterCycles != null) {
    if (input.meterHours != null && input.meterHours < n(task.asset.runningHours)) throw badRequest("Số giờ chạy nhập nhỏ hơn số đã ghi của máy");
    if (input.meterCycles != null && input.meterCycles < task.asset.operationCycles) throw badRequest("Số mẻ nhập nhỏ hơn số đã ghi của máy");
    await tx.assetMeterReading.create({ data: { assetId: task.assetId, runningHours: input.meterHours, cycles: input.meterCycles, note: `Ghi khi bảo trì ${task.code}`, recordedById: user.id } });
    await tx.asset.update({
      where: { id: task.assetId },
      data: { ...(input.meterHours != null ? { runningHours: input.meterHours } : {}), ...(input.meterCycles != null ? { operationCycles: input.meterCycles } : {}) },
    });
  }

  await tx.maintenanceRecord.update({
    where: { id: task.record.id },
    data: {
      finishedAt, durationMinutes: minutes, result: input.result, summary: input.summary, laborCost, outsourceCost, materialCost,
      meterHours: input.meterHours, meterCycles: input.meterCycles, exceptionReason, exceptionById: exceptionReason ? user.id : null, performedById: task.record.performedById ?? user.id,
    },
  });
  await tx.maintenanceTask.update({ where: { id: taskId }, data: { status: "COMPLETED", completedAt: finishedAt } });

  // Chi phí tự động (vật tư đã ghi khi xuất kho → gom 1 dòng)
  const costDate = dayOnly(finishedAt);
  const rows = [
    { category: "LABOR" as const, amount: laborCost, description: `Nhân công bảo trì ${task.code}` },
    { category: "MATERIAL" as const, amount: materialCost, description: `Vật tư bảo trì ${task.code}` },
    { category: "OUTSOURCE" as const, amount: outsourceCost, description: `Thuê ngoài bảo trì ${task.code}` },
  ].filter((r) => r.amount > 0);
  if (rows.length)
    await tx.maintenanceCost.createMany({
      data: rows.map((r) => ({ ...r, assetId: task.assetId, source: "PREVENTIVE" as const, costDate, maintenanceTaskId: taskId, isAuto: true, createdById: user.id })),
    });

  // Lịch tiếp theo
  const plan = task.plan;
  const freq = plan.frequencyType as FrequencyKey;
  let nextDueDate: Date;
  let nextDueMeter: number | null = null;
  let lastDoneMeter: number | null = null;
  if (isMeterBased(freq)) {
    const asset = await tx.asset.findUniqueOrThrow({ where: { id: task.assetId } });
    const isHours = freq === "RUNNING_HOURS";
    lastDoneMeter = isHours ? n(asset.runningHours) : asset.operationCycles;
    const r = nextMeterDue({ lastMeter: lastDoneMeter, interval: plan.intervalValue, currentMeter: lastDoneMeter, perDay: isHours ? s.hours_per_day : s.cycles_per_day, today: costDate });
    nextDueDate = r.dueDate;
    nextDueMeter = r.dueMeter;
  } else {
    nextDueDate = nextCalendarDue(freq, plan.intervalValue, costDate);
  }
  const updatedPlan = await tx.maintenancePlan.update({
    where: { id: plan.id },
    data: { lastDoneAt: costDate, lastDoneMeter, nextDueDate, nextDueMeter },
  });
  const nextTask = await ensureOpenTask(tx, updatedPlan);

  // Phát hiện hỏng → tạo phiếu sửa chữa
  let repairId: number | null = null;
  if (input.result === "NEEDS_REPAIR" && input.createRepair) {
    const open = await tx.repairRequest.findFirst({ where: { assetId: task.assetId, status: { notIn: ["COMPLETED", "CANCELLED"] } } });
    if (!open) {
      const failed = task.record.items.filter((i) => i.result === "FAIL").map((i) => i.content);
      const r = await tx.repairRequest.create({
        data: {
          code: await nextMonthlyCode(tx, "SC"),
          assetId: task.assetId,
          detectedAt: finishedAt,
          reporterId: user.id,
          description: `Phát hiện khi bảo trì ${task.code}: ${[input.summary, failed.length ? `Không đạt: ${failed.join(", ")}` : ""].filter(Boolean).join(". ")}`.slice(0, 2000),
          severity: "MEDIUM",
          priority: "NORMAL",
          machineStopped: false,
          status: "WAITING_ACCEPT",
          maintenanceTaskId: taskId,
        },
      });
      await tx.repairStatusHistory.create({ data: { repairRequestId: r.id, toStatus: "WAITING_ACCEPT", changedById: user.id, note: "Tạo từ bảo trì định kỳ" } });
      repairId = r.id;
    } else repairId = open.id;
  }
  await settleAssetStatus(tx, task.assetId, `Hoàn thành bảo trì ${task.code}`, "MAINTENANCE", taskId, user.id);
  return { nextTask, repairId, missing: missing.length };
}

/** Bỏ qua 1 lần bảo trì (có lý do) → sinh lịch kỳ sau */
export async function skipTask(tx: Tx, taskId: number, user: CurrentUser, reason: string) {
  const task = await tx.maintenanceTask.findUnique({ where: { id: taskId }, include: { plan: true } });
  if (!task) throw notFound("Việc bảo trì");
  if (task.status !== "PENDING" && task.status !== "IN_PROGRESS") throw conflict("Việc này đã kết thúc");
  await tx.maintenanceTask.update({ where: { id: taskId }, data: { status: "SKIPPED", skipReason: reason, completedAt: new Date() } });
  const freq = task.plan.frequencyType as FrequencyKey;
  const base = task.dueDate < dayOnly() ? dayOnly() : task.dueDate;
  const nextDueDate = isMeterBased(freq) ? addDays(dayOnly(), 7) : nextCalendarDue(freq, task.plan.intervalValue, base);
  const p = await tx.maintenancePlan.update({ where: { id: task.planId }, data: { nextDueDate } });
  await ensureOpenTask(tx, p);
  await settleAssetStatus(tx, task.assetId, `Bỏ qua bảo trì ${task.code}`, "MAINTENANCE", taskId, user.id);
}
