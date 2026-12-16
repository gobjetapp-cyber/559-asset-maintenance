import { api, idParam, parseBody } from "@/lib/api";
import { prisma } from "@/lib/db";
import { planSchema } from "@/lib/validators";
import { audit } from "@/lib/audit";
import { conflict, notFound } from "@/lib/errors";
import { ensureOpenTask } from "@/lib/maintenance";

export const GET = api(["plan.view"], async ({ params }) => {
  const id = idParam(params);
  const plan = await prisma.maintenancePlan.findUnique({
    where: { id },
    include: {
      asset: { select: { id: true, code: true, name: true, status: true, runningHours: true, operationCycles: true, categoryId: true } },
      assignee: { select: { id: true, fullName: true } },
      approvedBy: { select: { fullName: true } },
      createdBy: { select: { fullName: true } },
      checklist: { orderBy: { sortOrder: "asc" } },
      tasks: {
        orderBy: { dueDate: "desc" },
        take: 100,
        select: { id: true, code: true, dueDate: true, status: true, completedAt: true, skipReason: true, assignee: { select: { fullName: true } }, record: { select: { result: true, exceptionReason: true } } },
      },
    },
  });
  if (!plan) throw notFound("Kế hoạch");
  return { plan };
});

export const PATCH = api(["plan.edit"], async ({ req, params, user }) => {
  const id = idParam(params);
  const d = await parseBody(req, planSchema);
  const old = await prisma.maintenancePlan.findUnique({ where: { id }, include: { checklist: true } });
  if (!old) throw notFound("Kế hoạch");
  if (old.status === "CANCELLED") throw conflict("Kế hoạch đã hủy, không sửa được");
  if (d.assetId !== old.assetId && (await prisma.maintenanceTask.count({ where: { planId: id, status: { in: ["COMPLETED", "SKIPPED"] } } })))
    throw conflict("Kế hoạch đã có lịch sử thực hiện, không đổi sang thiết bị khác được. Hãy lập kế hoạch mới.");
  await prisma.$transaction(async (tx) => {
    const { checklist, approveNow: _a, ...rest } = d;
    void _a;
    await tx.maintenanceChecklist.deleteMany({ where: { planId: id } });
    const p = await tx.maintenancePlan.update({
      where: { id },
      data: {
        ...rest,
        nextDueDate: rest.nextDueDate ?? old.nextDueDate ?? rest.startDate,
        checklist: { create: checklist.map((c, i) => ({ ...c, sortOrder: i + 1 })) },
      },
    });
    // Việc chưa bắt đầu: cập nhật hạn / người làm theo kế hoạch mới
    await tx.maintenanceTask.updateMany({
      where: { planId: id, status: "PENDING" },
      data: { dueDate: p.nextDueDate ?? undefined, assigneeId: p.assigneeId, assetId: p.assetId },
    });
    await ensureOpenTask(tx, p);
    await audit(user, "PLAN_UPDATE", "MaintenancePlan", id, `Sửa kế hoạch ${old.code}`, old, d, tx);
  });
  return { id };
});

export const DELETE = api(["plan.edit"], async ({ params, user }) => {
  const id = idParam(params);
  const p = await prisma.maintenancePlan.findUnique({ where: { id }, include: { _count: { select: { tasks: { where: { status: { in: ["COMPLETED", "SKIPPED", "IN_PROGRESS"] } } } } } } });
  if (!p) throw notFound("Kế hoạch");
  if (p._count.tasks > 0) throw conflict("Kế hoạch đã có lịch sử thực hiện, không xóa được. Hãy chọn “Hủy kế hoạch”.");
  await prisma.$transaction(async (tx) => {
    await tx.maintenanceTask.deleteMany({ where: { planId: id } });
    await tx.maintenancePlan.delete({ where: { id } });
    await audit(user, "PLAN_DELETE", "MaintenancePlan", id, `Xóa kế hoạch ${p.code} – ${p.title}`, p, null, tx);
  });
  return { ok: true };
});
