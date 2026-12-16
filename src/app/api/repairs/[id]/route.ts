import { api, idParam, parseBody } from "@/lib/api";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { can } from "@/lib/auth";
import { conflict, forbidden, notFound } from "@/lib/errors";
import { repairUpdateSchema } from "@/lib/validators";
import { setAssetStatus, settleAssetStatus } from "@/lib/asset-status";

export const GET = api(["repair.view"], async ({ params }) => {
  const id = idParam(params);
  const r = await prisma.repairRequest.findUnique({
    where: { id },
    include: {
      asset: { select: { id: true, code: true, name: true, status: true, category: { select: { name: true } }, location: { select: { name: true } } } },
      reporter: { select: { id: true, fullName: true } },
      receiver: { select: { fullName: true } },
      technician: { select: { id: true, fullName: true } },
      department: { select: { name: true } },
      record: { include: { acceptedBy: { select: { fullName: true } } } },
      statusHistory: { orderBy: { changedAt: "asc" }, include: { changedBy: { select: { fullName: true } } } },
      materials: { orderBy: { createdAt: "asc" }, include: { sparePart: { select: { code: true, name: true, unit: true } } } },
      costs: { orderBy: { costDate: "asc" } },
    },
  });
  if (!r) throw notFound("Phiếu sửa chữa");
  const previous = await prisma.repairRequest.count({ where: { assetId: r.assetId, status: "COMPLETED", id: { not: id } } });
  const attachments = await prisma.attachment.findMany({ where: { entityType: { in: ["REPAIR_INCIDENT", "REPAIR_BEFORE", "REPAIR_AFTER"] }, entityId: id }, orderBy: { createdAt: "desc" } });
  return { ...r, previousRepairs: previous, attachments };
});

// Cập nhật nội dung xử lý (nguyên nhân, phương án, chi phí, người phụ trách)
export const PATCH = api(["repair.update", "repair.accept"], async ({ req, params, user }) => {
  const id = idParam(params);
  const d = await parseBody(req, repairUpdateSchema);
  const r = await prisma.repairRequest.findUnique({ where: { id }, include: { record: true } });
  if (!r) throw notFound("Phiếu sửa chữa");
  if (r.status === "COMPLETED" || r.status === "CANCELLED") throw conflict("Phiếu đã đóng, không sửa được");
  if (!can(user, "repair.update")) throw forbidden();
  const { severity, priority, technicianId, machineStopped, ...rec } = d;
  await prisma.$transaction(async (tx) => {
    await tx.repairRequest.update({ where: { id }, data: { severity, priority, technicianId: technicianId ?? null, machineStopped } });
    const recData = {
      causeCategory: rec.causeCategory ?? null,
      cause: rec.cause,
      solution: rec.solution,
      laborCost: rec.laborCost ?? 0,
      outsourceCost: rec.outsourceCost ?? 0,
      ...(rec.startedAt ? { startedAt: rec.startedAt } : {}),
    };
    await tx.repairRecord.upsert({ where: { repairRequestId: id }, update: recData, create: { repairRequestId: id, ...recData } });
    if (machineStopped !== r.machineStopped) {
      if (machineStopped) {
        const a = await tx.asset.findUniqueOrThrow({ where: { id: r.assetId } });
        if (a.status !== "STOPPED" && a.status !== "DISPOSED") await setAssetStatus(tx, r.assetId, "BROKEN", `Phiếu ${r.code}: máy phải dừng`, "REPAIR", id, user.id);
      } else await settleAssetStatus(tx, r.assetId, `Phiếu ${r.code}: máy vẫn chạy được`, "REPAIR", id, user.id);
    }
    await audit(user, "REPAIR_UPDATE", "RepairRequest", id, `Cập nhật phiếu ${r.code}`, { request: { severity: r.severity, priority: r.priority }, record: r.record }, d, tx);
  });
  return { ok: true };
});
