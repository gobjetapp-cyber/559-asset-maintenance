import { z } from "zod";
import { api, idParam, parseBody } from "@/lib/api";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { conflict, notFound } from "@/lib/errors";
import { optId, reqDate } from "@/lib/validators";

export const GET = api(["task.view"], async ({ params }) => {
  const id = idParam(params);
  const task = await prisma.maintenanceTask.findUnique({
    where: { id },
    include: {
      asset: { select: { id: true, code: true, name: true, status: true, runningHours: true, operationCycles: true, location: { select: { name: true } } } },
      plan: { select: { id: true, code: true, title: true, description: true, frequencyType: true, intervalValue: true, estimatedMinutes: true, materialsNote: true, estimatedCost: true, note: true } },
      assignee: { select: { id: true, fullName: true } },
      record: {
        include: {
          items: { orderBy: { sortOrder: "asc" } },
          performedBy: { select: { fullName: true } },
          exceptionBy: { select: { fullName: true } },
        },
      },
      materials: { include: { sparePart: { select: { code: true, name: true, unit: true } } }, orderBy: { createdAt: "asc" } },
    },
  });
  if (!task) throw notFound("Việc bảo trì");
  const attachments = await prisma.attachment.findMany({ where: { entityType: "MAINTENANCE", entityId: id }, orderBy: { createdAt: "desc" } });
  const repair = await prisma.repairRequest.findFirst({ where: { maintenanceTaskId: id }, select: { id: true, code: true, status: true } });
  return { task, attachments, repair };
});

const schema = z.object({ assigneeId: optId, dueDate: reqDate("ngày hạn") });
// Giao việc / dời hạn
export const PATCH = api(["plan.edit", "plan.approve"], async ({ req, params, user }) => {
  const id = idParam(params);
  const d = await parseBody(req, schema);
  const t = await prisma.maintenanceTask.findUnique({ where: { id } });
  if (!t) throw notFound("Việc bảo trì");
  if (t.status !== "PENDING" && t.status !== "IN_PROGRESS") throw conflict("Việc đã kết thúc");
  await prisma.$transaction(async (tx) => {
    await tx.maintenanceTask.update({ where: { id }, data: d });
    await tx.maintenancePlan.update({ where: { id: t.planId }, data: { nextDueDate: d.dueDate } });
    await audit(user, "TASK_RESCHEDULE", "MaintenanceTask", id, `Giao việc / dời hạn ${t.code}`, { assigneeId: t.assigneeId, dueDate: t.dueDate }, d, tx);
  });
  return { ok: true };
});
