import { z } from "zod";
import { api, idParam, parseBody } from "@/lib/api";
import { prisma } from "@/lib/db";
import { assertCan } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { conflict, notFound } from "@/lib/errors";
import { ensureOpenTask, initialDue } from "@/lib/maintenance";
import { notify } from "@/lib/alerts";

const schema = z.object({ action: z.enum(["approve", "pause", "resume", "cancel"]), reason: z.string().trim().max(1000).optional() });
const LABEL = { approve: "Duyệt", pause: "Tạm dừng", resume: "Áp dụng lại", cancel: "Hủy" };

export const POST = api(["plan.approve", "plan.edit"], async ({ req, params, user }) => {
  const id = idParam(params);
  const { action, reason } = await parseBody(req, schema);
  assertCan(user, "plan.approve");
  const p = await prisma.maintenancePlan.findUnique({ where: { id }, include: { asset: true, checklist: true } });
  if (!p) throw notFound("Kế hoạch");
  if (p.status === "CANCELLED") throw conflict("Kế hoạch đã hủy");
  await prisma.$transaction(async (tx) => {
    if (action === "approve" || action === "resume") {
      if (p.asset.status === "DISPOSED" || p.asset.status === "STOPPED") throw conflict("Thiết bị đang ngừng / đã thanh lý");
      if (action === "approve" && p.status !== "DRAFT") throw conflict("Kế hoạch không ở trạng thái chờ duyệt");
      if (action === "resume" && p.status !== "PAUSED") throw conflict("Kế hoạch không ở trạng thái tạm dừng");
      let up = await tx.maintenancePlan.update({
        where: { id },
        data: { status: "APPROVED", ...(action === "approve" ? { approvedById: user.id, approvedAt: new Date() } : {}) },
      });
      up = await tx.maintenancePlan.update({ where: { id }, data: await initialDue(tx, up) });
      await ensureOpenTask(tx, up);
    } else {
      if (action === "pause" && p.status !== "APPROVED") throw conflict("Chỉ tạm dừng được kế hoạch đang áp dụng");
      await tx.maintenancePlan.update({ where: { id }, data: { status: action === "pause" ? "PAUSED" : "CANCELLED" } });
      await tx.maintenanceTask.updateMany({
        where: { planId: id, status: "PENDING" },
        data: { status: "CANCELLED", skipReason: `Kế hoạch ${action === "pause" ? "tạm dừng" : "bị hủy"}${reason ? ": " + reason : ""}` },
      });
    }
    await audit(user, "PLAN_" + action.toUpperCase(), "MaintenancePlan", id, `${LABEL[action]} kế hoạch ${p.code}${reason ? ": " + reason : ""}`, { status: p.status }, { action, reason }, tx);
  });
  if (action === "approve" && p.assigneeId)
    await notify([p.assigneeId], { type: "PLAN_APPROVED", title: `Kế hoạch ${p.code} đã được duyệt`, message: `${p.asset.code} – ${p.title}`, link: `/ke-hoach/${id}`, dedupeKey: `plan-approved-${id}` });
  return { ok: true };
});
