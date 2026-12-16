import { api, idParam, parseBody } from "@/lib/api";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { completeSchema } from "@/lib/validators";
import { completeTask } from "@/lib/maintenance";
import { notify, usersWithPerm } from "@/lib/alerts";

export const POST = api(["task.execute"], async ({ req, params, user }) => {
  const id = idParam(params);
  const d = await parseBody(req, completeSchema);
  const r = await prisma.$transaction(async (tx) => {
    const res = await completeTask(tx, id, user, d);
    const t = await tx.maintenanceTask.findUniqueOrThrow({ where: { id }, include: { asset: { select: { code: true } } } });
    await audit(user, d.exceptionReason && res.missing ? "TASK_COMPLETE_EXCEPTION" : "TASK_COMPLETE", "MaintenanceTask", id,
      `Hoàn thành bảo trì ${t.code} (${t.asset.code})${res.missing ? ` – NGOẠI LỆ ${res.missing} mục chưa kiểm: ${d.exceptionReason}` : ""}`, null, d, tx);
    return { ...res, assetCode: t.asset.code, code: t.code };
  });
  if (r.repairId)
    await notify(await usersWithPerm("repair.accept"), { type: "REPAIR_NEW", title: `Phiếu sửa chữa mới từ bảo trì: ${r.assetCode}`, link: `/sua-chua/${r.repairId}`, dedupeKey: `repair-new-${r.repairId}` });
  return { ok: true, nextTaskId: r.nextTask?.id ?? null, repairId: r.repairId };
});
