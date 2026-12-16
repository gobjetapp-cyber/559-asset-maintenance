import type { Tx } from "./db";
import type { AssetStatus } from "@/generated/prisma/client";

/** Đổi tình trạng máy và ghi lịch sử (bỏ qua nếu không đổi) */
export async function setAssetStatus(
  tx: Tx,
  assetId: number,
  to: AssetStatus,
  reason: string,
  refType: "MANUAL" | "REPAIR" | "MAINTENANCE",
  refId: number | null,
  userId: number | null,
) {
  const a = await tx.asset.findUniqueOrThrow({ where: { id: assetId }, select: { status: true } });
  if (a.status === to) return false;
  await tx.asset.update({
    where: { id: assetId },
    data: { status: to, ...(to === "DISPOSED" ? { disposedAt: new Date(), disposalReason: reason } : {}) },
  });
  await tx.assetStatusHistory.create({ data: { assetId, fromStatus: a.status, toStatus: to, reason, refType, refId, changedById: userId } });
  return true;
}

/** Sau khi xong sửa chữa / bảo trì: trả máy về đúng tình trạng còn lại */
export async function settleAssetStatus(tx: Tx, assetId: number, reason: string, refType: "REPAIR" | "MAINTENANCE", refId: number, userId: number | null) {
  const a = await tx.asset.findUniqueOrThrow({ where: { id: assetId }, select: { status: true } });
  if (a.status === "STOPPED" || a.status === "DISPOSED") return;
  const openRepair = await tx.repairRequest.findFirst({
    where: { assetId, status: { notIn: ["COMPLETED", "CANCELLED"] }, machineStopped: true },
    select: { id: true },
  });
  if (openRepair) return setAssetStatus(tx, assetId, "BROKEN", "Còn phiếu sửa chữa chưa xong", refType, refId, userId);
  const inMaint = await tx.maintenanceTask.findFirst({ where: { assetId, status: "IN_PROGRESS" }, select: { id: true } });
  if (inMaint) return setAssetStatus(tx, assetId, "MAINTENANCE", "Đang bảo trì", refType, refId, userId);
  return setAssetStatus(tx, assetId, "ACTIVE", reason, refType, refId, userId);
}
