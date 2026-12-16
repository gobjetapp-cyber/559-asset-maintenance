import "server-only";
import type { Tx } from "./db";
import type { RepairStatus } from "@/generated/prisma/client";
import { badRequest, conflict, forbidden, notFound } from "./errors";
import { can, type CurrentUser } from "./auth";
import { setAssetStatus, settleAssetStatus } from "./asset-status";
import { dayOnly } from "./schedule";
import { getSettings } from "./settings";
import { REPAIR_STATUS } from "./labels";
import { returnMaterial } from "./inventory";

export type RepairAction = "accept" | "wait_parts" | "resume" | "finish" | "approve" | "reject" | "cancel";

const OPEN: RepairStatus[] = ["NEW", "WAITING_ACCEPT", "IN_PROGRESS", "WAITING_PARTS", "WAITING_ACCEPTANCE"];
export const isOpen = (s: RepairStatus) => OPEN.includes(s);

/** Các bước chuyển trạng thái hợp lệ */
const FLOW: Record<RepairAction, { from: RepairStatus[]; to: RepairStatus; perm: "repair.accept" | "repair.update" | "repair.approve" | "repair.cancel" }> = {
  accept: { from: ["NEW", "WAITING_ACCEPT"], to: "IN_PROGRESS", perm: "repair.accept" },
  wait_parts: { from: ["IN_PROGRESS"], to: "WAITING_PARTS", perm: "repair.update" },
  resume: { from: ["WAITING_PARTS"], to: "IN_PROGRESS", perm: "repair.update" },
  finish: { from: ["IN_PROGRESS"], to: "WAITING_ACCEPTANCE", perm: "repair.update" },
  approve: { from: ["WAITING_ACCEPTANCE"], to: "COMPLETED", perm: "repair.approve" },
  reject: { from: ["WAITING_ACCEPTANCE"], to: "IN_PROGRESS", perm: "repair.approve" },
  cancel: { from: ["NEW", "WAITING_ACCEPT", "IN_PROGRESS", "WAITING_PARTS"], to: "CANCELLED", perm: "repair.cancel" },
};

export async function repairAction(
  tx: Tx,
  id: number,
  user: CurrentUser,
  action: RepairAction,
  opts: { technicianId?: number | null; note?: string | null },
) {
  const r = await tx.repairRequest.findUnique({ where: { id }, include: { record: true, asset: true } });
  if (!r) throw notFound("Phiếu sửa chữa");
  const f = FLOW[action];
  // Người báo hỏng được tự hủy phiếu của mình khi chưa ai tiếp nhận
  const selfCancel = action === "cancel" && r.reporterId === user.id && (r.status === "WAITING_ACCEPT" || r.status === "NEW");
  if (!can(user, f.perm) && !selfCancel) throw forbidden();
  if (!f.from.includes(r.status))
    throw conflict(`Phiếu đang “${REPAIR_STATUS[r.status].label}”, không thể thực hiện thao tác này`);
  const now = new Date();
  const data: Record<string, unknown> = { status: f.to };
  const rec: Record<string, unknown> = {};

  if (action === "accept") {
    data.receiverId = user.id;
    data.receivedAt = now;
    data.technicianId = opts.technicianId ?? r.technicianId ?? user.id;
    rec.startedAt = r.record?.startedAt ?? now;
  }
  if (action === "finish") {
    if (!r.record?.cause?.trim() || !r.record?.solution?.trim()) throw badRequest("Ghi nguyên nhân và phương án xử lý trước khi báo sửa xong");
    rec.finishedAt = now;
    const start = r.record?.startedAt ?? r.receivedAt ?? r.detectedAt;
    rec.repairMinutes = Math.max(1, Math.round((now.getTime() - start.getTime()) / 60000));
  }
  if (action === "cancel") {
    if (!opts.note) throw badRequest("Ghi rõ lý do hủy phiếu");
    data.cancelReason = opts.note;
    // Trả lại kho vật tư đã xuất cho phiếu bị hủy
    const mats = await tx.maintenanceMaterial.findMany({ where: { repairRequestId: id } });
    for (const m of mats) await returnMaterial(tx, m.id, user.id, `hủy phiếu ${r.code}`);
  }
  if (action === "reject") {
    if (!opts.note) throw badRequest("Ghi rõ lý do nghiệm thu không đạt");
    rec.acceptancePassed = false;
    rec.acceptanceNote = opts.note;
    rec.finishedAt = null;
  }
  if (action === "approve") {
    const s = await getSettings();
    const finishedAt = r.record?.finishedAt ?? now;
    const repairMinutes = r.record?.repairMinutes ?? Math.max(1, Math.round((finishedAt.getTime() - (r.record?.startedAt ?? r.detectedAt).getTime()) / 60000));
    const labor = r.record?.laborCost != null && Number(r.record.laborCost) > 0 ? Number(r.record.laborCost) : Math.round(((repairMinutes / 60) * s.labor_rate) / 1000) * 1000;
    const mats = await tx.maintenanceMaterial.aggregate({ where: { repairRequestId: id }, _sum: { totalCost: true } });
    const materialCost = Number(mats._sum.totalCost ?? 0);
    const outsource = Number(r.record?.outsourceCost ?? 0);
    Object.assign(rec, {
      acceptancePassed: true,
      acceptanceNote: opts.note ?? "Nghiệm thu đạt",
      acceptedById: user.id,
      acceptedAt: now,
      laborCost: labor,
      materialCost,
      repairMinutes,
      // Thời gian dừng máy: từ lúc phát hiện đến lúc sửa xong (chỉ tính khi máy phải dừng)
      downtimeMinutes: r.machineStopped ? Math.max(0, Math.round((finishedAt.getTime() - r.detectedAt.getTime()) / 60000)) : 0,
    });
    const costDate = dayOnly(now);
    const rows = [
      { category: "LABOR" as const, amount: labor, description: `Nhân công sửa chữa ${r.code}` },
      { category: "MATERIAL" as const, amount: materialCost, description: `Vật tư sửa chữa ${r.code}` },
      { category: "OUTSOURCE" as const, amount: outsource, description: `Thuê ngoài sửa chữa ${r.code}` },
    ].filter((x) => x.amount > 0);
    if (rows.length)
      await tx.maintenanceCost.createMany({
        data: rows.map((x) => ({ ...x, assetId: r.assetId, source: "CORRECTIVE" as const, costDate, repairRequestId: id, isAuto: true, createdById: user.id })),
      });
  }

  await tx.repairRequest.update({ where: { id }, data });
  if (Object.keys(rec).length) await tx.repairRecord.upsert({ where: { repairRequestId: id }, update: rec, create: { repairRequestId: id, ...rec } });
  await tx.repairStatusHistory.create({ data: { repairRequestId: id, fromStatus: r.status, toStatus: f.to, note: opts.note ?? null, changedById: user.id } });

  // Tình trạng máy
  if (action === "approve" || action === "cancel") await settleAssetStatus(tx, r.assetId, action === "approve" ? `Nghiệm thu sửa chữa ${r.code} đạt` : `Hủy phiếu ${r.code}`, "REPAIR", id, user.id);
  return { from: r.status, to: f.to, request: r };
}

/** Khi báo hỏng: máy phải dừng → "Đang hỏng" */
export async function markBrokenOnCreate(tx: Tx, assetId: number, repairId: number, machineStopped: boolean, desc: string, userId: number) {
  if (!machineStopped) return;
  const a = await tx.asset.findUniqueOrThrow({ where: { id: assetId } });
  if (a.status === "STOPPED" || a.status === "DISPOSED") return;
  await setAssetStatus(tx, assetId, "BROKEN", desc.slice(0, 200), "REPAIR", repairId, userId);
}
