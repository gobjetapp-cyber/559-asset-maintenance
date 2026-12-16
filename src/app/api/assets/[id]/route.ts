import { api, idParam, parseBody } from "@/lib/api";
import { prisma } from "@/lib/db";
import { assetSchema } from "@/lib/validators";
import { audit } from "@/lib/audit";
import { conflict, notFound } from "@/lib/errors";
import { removeAttachmentsFor } from "@/lib/storage";

export const GET = api(["asset.view"], async ({ params }) => {
  const id = idParam(params);
  const asset = await prisma.asset.findUnique({
    where: { id },
    include: {
      category: true,
      supplier: { select: { id: true, name: true, phone: true } },
      location: true,
      department: true,
      responsibleUser: { select: { id: true, fullName: true, phone: true } },
      createdBy: { select: { fullName: true } },
      plans: {
        orderBy: [{ status: "asc" }, { nextDueDate: "asc" }],
        include: { assignee: { select: { fullName: true } }, _count: { select: { checklist: true } } },
      },
      spareParts: { include: { sparePart: { select: { id: true, code: true, name: true, unit: true, quantityOnHand: true, minQuantity: true } } } },
    },
  });
  if (!asset) throw notFound("Tài sản");

  const [costAgg, costByCat, repairAgg, openRepairs, attachments, pendingTasks] = await Promise.all([
    prisma.maintenanceCost.aggregate({ where: { assetId: id }, _sum: { amount: true } }),
    prisma.maintenanceCost.groupBy({ by: ["source"], where: { assetId: id }, _sum: { amount: true } }),
    prisma.repairRecord.aggregate({
      where: { request: { assetId: id, status: "COMPLETED" } },
      _sum: { downtimeMinutes: true, repairMinutes: true },
      _count: true,
    }),
    prisma.repairRequest.findMany({
      where: { assetId: id, status: { notIn: ["COMPLETED", "CANCELLED"] } },
      select: { id: true, code: true, status: true, severity: true, detectedAt: true, description: true },
    }),
    prisma.attachment.findMany({ where: { entityType: { in: ["ASSET_IMAGE", "ASSET_DOC"] }, entityId: id }, orderBy: { createdAt: "desc" } }),
    prisma.maintenanceTask.findMany({
      where: { assetId: id, status: { in: ["PENDING", "IN_PROGRESS"] } },
      select: { id: true, code: true, dueDate: true, status: true, plan: { select: { title: true } } },
      orderBy: { dueDate: "asc" },
    }),
  ]);

  return {
    asset,
    summary: {
      totalCost: Number(costAgg._sum.amount ?? 0),
      costBySource: Object.fromEntries(costByCat.map((c) => [c.source, Number(c._sum.amount ?? 0)])),
      repairCount: repairAgg._count,
      downtimeMinutes: repairAgg._sum.downtimeMinutes ?? 0,
      repairMinutes: repairAgg._sum.repairMinutes ?? 0,
    },
    openRepairs,
    pendingTasks,
    attachments,
  };
});

export const PATCH = api(["asset.edit"], async ({ req, params, user }) => {
  const id = idParam(params);
  const data = await parseBody(req, assetSchema);
  const old = await prisma.asset.findUnique({ where: { id } });
  if (!old) throw notFound("Tài sản");
  if (data.code !== old.code && (await prisma.asset.findUnique({ where: { code: data.code } })))
    throw conflict(`Mã tài sản ${data.code} đã tồn tại`);
  if (data.runningHours != null && data.runningHours < Number(old.runningHours))
    throw conflict("Số giờ chạy không được nhỏ hơn số đã ghi trước đó");
  const updated = await prisma.$transaction(async (tx) => {
    const a = await tx.asset.update({
      where: { id },
      data: { ...data, runningHours: data.runningHours ?? old.runningHours, operationCycles: data.operationCycles ?? old.operationCycles },
    });
    await audit(user, "ASSET_UPDATE", "Asset", id, `Sửa tài sản ${a.code}`, old, a, tx);
    return a;
  });
  return { id: updated.id };
});

export const DELETE = api(["asset.delete"], async ({ params, user }) => {
  const id = idParam(params);
  const a = await prisma.asset.findUnique({
    where: { id },
    include: { _count: { select: { plans: true, tasks: true, repairs: true, costs: true, materials: true, inventoryTxns: true, records: true } } },
  });
  if (!a) throw notFound("Tài sản");
  const used = Object.values(a._count).some((n) => n > 0);
  if (used)
    throw conflict(
      "Tài sản đã có lịch sử bảo trì / sửa chữa / chi phí nên không được xóa để giữ hồ sơ. Hãy chuyển sang “Ngừng hoạt động” hoặc “Thanh lý”.",
    );
  await prisma.$transaction(async (tx) => {
    await tx.assetStatusHistory.deleteMany({ where: { assetId: id } });
    await tx.assetMeterReading.deleteMany({ where: { assetId: id } });
    await tx.asset.delete({ where: { id } });
    await audit(user, "ASSET_DELETE", "Asset", id, `Xóa tài sản ${a.code} – ${a.name} (nhập nhầm, chưa phát sinh lịch sử)`, a, null, tx);
  });
  await removeAttachmentsFor(["ASSET_IMAGE", "ASSET_DOC"], id);
  return { ok: true };
});
