import "server-only";
// Xóa hẳn phiếu sửa chữa (CHỈ ADMIN) – dùng chung cho nút trong app và script scripts/xoa-phieu-sua-chua.ts.
// Xóa: phiếu, kết quả sửa, lịch sử trạng thái phiếu, chi phí của phiếu, ảnh/file đính kèm, thông báo trỏ tới phiếu,
//      lịch sử tình trạng máy do phiếu này ghi.
// Vật tư đã xuất cho phiếu: trả lại kho (ghi phiếu nhập trả lại), phiếu xuất/nhập cũ GIỮ trong lịch sử kho, chỉ bỏ liên kết.
// Không xóa nhật ký hệ thống (audit_logs) cũ; ghi thêm 1 dòng nhật ký cho lần xóa.
// KPI (MTBF/MTTR, thời gian dừng máy) và báo cáo chi phí tính trực tiếp từ dữ liệu nên tự cập nhật sau khi xóa.
import { prisma, type Tx } from "./db";
import { notFound } from "./errors";
import { returnMaterial } from "./inventory";
import { settleAssetStatus } from "./asset-status";
import { deleteStored } from "./storage";
import { audit } from "./audit";
import type { CurrentUser } from "./auth";

type Db = Tx | typeof prisma;
export const REPAIR_ATTACH_TYPES = ["REPAIR_INCIDENT", "REPAIR_BEFORE", "REPAIR_AFTER"];
const OPEN = ["NEW", "WAITING_ACCEPT", "IN_PROGRESS", "WAITING_PARTS", "WAITING_ACCEPTANCE"];

const notifWhere = (id: number) => ({ OR: [{ link: `/sua-chua/${id}` }, { link: { startsWith: `/sua-chua/${id}?` } }, { link: { startsWith: `/sua-chua/${id}#` } }] });

export type RepairDeletePreview = {
  id: number;
  code: string;
  status: string;
  createdAt: Date;
  asset: { id: number; code: string; name: string; status: string };
  description: string;
  counts: {
    record: number;
    statusHistory: number;
    costs: number;
    costAmount: number;
    materials: number;
    inventoryTxns: number;
    partInstallations: number;
    attachments: number;
    notifications: number;
    assetStatusHistory: number;
    auditLogsKept: number;
  };
  materials: { code: string; name: string; unit: string; quantity: number }[];
  attachments: { fileName: string; storedName: string }[];
};

/** Liệt kê phiếu và mọi bản ghi liên quan sẽ bị xóa / hoàn lại (không thay đổi gì) */
export async function previewRepairDeletion(db: Db, where: { id: number } | { code: string }): Promise<RepairDeletePreview> {
  const r = await db.repairRequest.findUnique({
    where,
    include: { asset: { select: { id: true, code: true, name: true, status: true } } },
  });
  if (!r) throw notFound(`Phiếu sửa chữa ${"code" in where ? where.code : ""}`.trim());
  const id = r.id;
  const [record, statusHistory, costs, mats, inventoryTxns, partInstallations, attachments, notifications, assetStatusHistory, auditLogsKept] = await Promise.all([
    db.repairRecord.count({ where: { repairRequestId: id } }),
    db.repairStatusHistory.count({ where: { repairRequestId: id } }),
    db.maintenanceCost.findMany({ where: { repairRequestId: id }, select: { amount: true } }),
    db.maintenanceMaterial.findMany({ where: { repairRequestId: id }, include: { sparePart: { select: { code: true, name: true, unit: true } } } }),
    db.inventoryTransaction.count({ where: { repairRequestId: id } }),
    db.partInstallation.count({ where: { repairRequestId: id } }),
    db.attachment.findMany({ where: { entityType: { in: REPAIR_ATTACH_TYPES }, entityId: id }, select: { fileName: true, storedName: true } }),
    db.notification.count({ where: notifWhere(id) }),
    db.assetStatusHistory.count({ where: { refType: "REPAIR", refId: id } }),
    db.auditLog.count({ where: { entityType: "RepairRequest", entityId: String(id) } }),
  ]);
  return {
    id,
    code: r.code,
    status: r.status,
    createdAt: r.createdAt,
    asset: r.asset,
    description: r.description,
    counts: {
      record,
      statusHistory,
      costs: costs.length,
      costAmount: costs.reduce((s, c) => s + Number(c.amount), 0),
      materials: mats.length,
      inventoryTxns,
      partInstallations,
      attachments: attachments.length,
      notifications,
      assetStatusHistory,
      auditLogsKept,
    },
    materials: mats.map((m) => ({ code: m.sparePart.code, name: m.sparePart.name, unit: m.sparePart.unit, quantity: Number(m.quantity) })),
    attachments,
  };
}

export type RepairDeleteResult = {
  code: string;
  assetCode: string;
  deleted: {
    record: number;
    statusHistory: number;
    costs: number;
    costAmount: number;
    attachments: number;
    notifications: number;
    assetStatusHistory: number;
    partInstallations: number;
  };
  returnedMaterials: number;
  inventoryTxnsUnlinked: number;
  storedFiles: string[];
};

/**
 * Xóa 1 phiếu trong giao dịch tx. Gọi deleteRepairFiles(result.storedFiles) SAU khi giao dịch xong
 * (nếu giao dịch lỗi thì file vẫn còn).
 */
export async function deleteRepairRequest(tx: Tx, id: number, user: CurrentUser, via: string): Promise<RepairDeleteResult> {
  // Khóa dòng phiếu để 2 người không xóa / thao tác cùng lúc
  const locked = await tx.$queryRaw<{ id: number }[]>`SELECT id FROM repair_requests WHERE id = ${id} FOR UPDATE`;
  if (!locked.length) throw notFound("Phiếu sửa chữa");
  const p = await previewRepairDeletion(tx, { id });
  const userId = user.id;

  // 1. Vật tư còn ghi "đã dùng" cho phiếu → trả lại kho (ghi phiếu nhập trả lại, bỏ lần lắp linh kiện)
  const mats = await tx.maintenanceMaterial.findMany({ where: { repairRequestId: id }, select: { id: true } });
  for (const m of mats) await returnMaterial(tx, m.id, userId, `xóa phiếu ${p.code}`);

  // 2. Lần lắp linh kiện còn sót lại của phiếu (đã bị thay sau đó) → bỏ
  const partInstallations = (await tx.partInstallation.deleteMany({ where: { repairRequestId: id } })).count;

  // 3. Giữ toàn bộ phiếu xuất/nhập kho trong lịch sử, chỉ bỏ liên kết tới phiếu và ghi chú lại
  const note = `(phiếu ${p.code} đã xóa)`;
  const inventoryTxnsUnlinked = await tx.$executeRaw`
    UPDATE inventory_transactions SET repair_request_id = NULL,
      note = CASE WHEN note LIKE '%' || ${p.code} || '%' THEN note ELSE trim(COALESCE(note, '') || ' ' || ${note}) END
    WHERE repair_request_id = ${id}`;

  // 4. Chi phí, kết quả sửa, lịch sử phiếu, ảnh, thông báo, lịch sử tình trạng máy do phiếu ghi
  const costs = (await tx.maintenanceCost.deleteMany({ where: { repairRequestId: id } })).count;
  const record = (await tx.repairRecord.deleteMany({ where: { repairRequestId: id } })).count;
  const statusHistory = (await tx.repairStatusHistory.deleteMany({ where: { repairRequestId: id } })).count;
  const atts = await tx.attachment.findMany({ where: { entityType: { in: REPAIR_ATTACH_TYPES }, entityId: id }, select: { id: true, storedName: true } });
  await tx.attachment.deleteMany({ where: { id: { in: atts.map((a) => a.id) } } });
  const notifications = (await tx.notification.deleteMany({ where: notifWhere(id) })).count;
  const assetStatusHistory = (await tx.assetStatusHistory.deleteMany({ where: { refType: "REPAIR", refId: id } })).count;
  await tx.repairRequest.delete({ where: { id } });

  // 5. Phiếu chưa đóng làm máy "Đang hỏng" → trả máy về đúng tình trạng còn lại
  if (OPEN.includes(p.status)) await settleAssetStatus(tx, p.asset.id, `Xóa phiếu ${p.code}`, "REPAIR", id, userId);

  const result: RepairDeleteResult = {
    code: p.code,
    assetCode: p.asset.code,
    deleted: { record, statusHistory, costs, costAmount: p.counts.costAmount, attachments: atts.length, notifications, assetStatusHistory, partInstallations },
    returnedMaterials: mats.length,
    inventoryTxnsUnlinked,
    storedFiles: atts.map((a) => a.storedName),
  };
  const d = result.deleted;
  await audit(
    user,
    "REPAIR_DELETE",
    "RepairRequest",
    id,
    `Xóa phiếu ${p.code} (máy ${p.asset.code}, trạng thái ${p.status}) ${via}: ${d.record} kết quả sửa, ${d.statusHistory} lịch sử phiếu, ` +
      `${d.costs} dòng chi phí (${d.costAmount.toLocaleString("vi-VN")} đ), ${mats.length} vật tư trả lại kho, ${d.attachments} file, ` +
      `${d.notifications} thông báo, ${d.assetStatusHistory} lịch sử tình trạng máy`,
    { request: { id, code: p.code, status: p.status, createdAt: p.createdAt, description: p.description, assetCode: p.asset.code }, counts: p.counts, materials: p.materials },
    { deleted: d, returnedMaterials: mats.length, inventoryTxnsUnlinked },
    tx,
  );
  return result;
}

/** Xóa file ảnh/tài liệu trên ổ đĩa (gọi sau khi giao dịch đã lưu) */
export async function deleteRepairFiles(storedNames: string[]) {
  for (const s of storedNames) await deleteStored(s);
}

export const DELETE_TX_OPTIONS = { timeout: 60000, maxWait: 20000 };
