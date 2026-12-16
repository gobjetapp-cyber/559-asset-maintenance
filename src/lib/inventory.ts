import "server-only";
import type { Tx } from "./db";
import { badRequest, notFound } from "./errors";
import { nextMonthlyCode } from "./codes";
import { installPart, undoInstall } from "./part-install";

const n = (v: unknown) => Number(v ?? 0);

/** Nhập kho: cộng tồn, có thể cập nhật đơn giá mới */
export async function stockIn(
  tx: Tx,
  p: { sparePartId: number; quantity: number; unitPrice?: number | null; supplierId?: number | null; note?: string | null; userId: number; updatePrice?: boolean },
) {
  if (!(p.quantity > 0)) throw badRequest("Số lượng nhập phải lớn hơn 0");
  const rows = await tx.$queryRaw<{ before: string; after: string; unit_price: string }[]>`
    UPDATE spare_parts SET quantity_on_hand = quantity_on_hand + ${p.quantity}, updated_at = now()
    WHERE id = ${p.sparePartId}
    RETURNING (quantity_on_hand - ${p.quantity})::text AS before, quantity_on_hand::text AS after, unit_price::text`;
  if (!rows.length) throw notFound("Vật tư");
  const price = p.unitPrice ?? n(rows[0].unit_price);
  if (p.updatePrice && p.unitPrice != null) await tx.sparePart.update({ where: { id: p.sparePartId }, data: { unitPrice: p.unitPrice } });
  return tx.inventoryTransaction.create({
    data: {
      code: await nextMonthlyCode(tx, "NK"),
      sparePartId: p.sparePartId,
      type: "IN",
      quantity: p.quantity,
      unitPrice: price,
      totalAmount: Math.round(price * p.quantity),
      balanceBefore: rows[0].before,
      balanceAfter: rows[0].after,
      supplierId: p.supplierId ?? null,
      note: p.note ?? null,
      performedById: p.userId,
    },
  });
}

/**
 * Xuất kho. Trừ tồn bằng 1 câu lệnh có điều kiện "tồn >= số xuất" → không bao giờ xuất vượt tồn,
 * kể cả khi 2 người bấm xuất cùng lúc. Nếu gắn phiếu sửa chữa / việc bảo trì thì ghi vật tư đã dùng.
 */
export async function stockOut(
  tx: Tx,
  p: {
    sparePartId: number;
    quantity: number;
    userId: number;
    assetId?: number | null;
    repairRequestId?: number | null;
    maintenanceTaskId?: number | null;
    note?: string | null;
    /** Linh kiện có theo dõi thời gian dùng: lắp mới thì tháo cái cũ nhất đang lắp trên máy (mặc định có) */
    replaceOld?: boolean;
  },
) {
  if (!(p.quantity > 0)) throw badRequest("Số lượng xuất phải lớn hơn 0");
  const rows = await tx.$queryRaw<{ before: string; after: string; unit_price: string; name: string; unit: string; track_life: boolean }[]>`
    UPDATE spare_parts SET quantity_on_hand = quantity_on_hand - ${p.quantity}, updated_at = now()
    WHERE id = ${p.sparePartId} AND is_active AND quantity_on_hand >= ${p.quantity}
    RETURNING (quantity_on_hand + ${p.quantity})::text AS before, quantity_on_hand::text AS after, unit_price::text, name, unit, track_life`;
  if (!rows.length) {
    const part = await tx.sparePart.findUnique({ where: { id: p.sparePartId } });
    if (!part) throw notFound("Vật tư");
    if (!part.isActive) throw badRequest(`Vật tư ${part.name} đã ngừng sử dụng`);
    throw badRequest(`Không đủ tồn kho: ${part.name} chỉ còn ${n(part.quantityOnHand).toLocaleString("vi-VN")} ${part.unit}`);
  }
  const price = n(rows[0].unit_price);
  const total = Math.round(price * p.quantity);
  const txn = await tx.inventoryTransaction.create({
    data: {
      code: await nextMonthlyCode(tx, "XK"),
      sparePartId: p.sparePartId,
      type: "OUT",
      quantity: -p.quantity,
      unitPrice: price,
      totalAmount: total,
      balanceBefore: rows[0].before,
      balanceAfter: rows[0].after,
      assetId: p.assetId ?? null,
      repairRequestId: p.repairRequestId ?? null,
      maintenanceTaskId: p.maintenanceTaskId ?? null,
      note: p.note ?? null,
      performedById: p.userId,
    },
  });
  if (p.assetId && (p.repairRequestId || p.maintenanceTaskId)) {
    await tx.maintenanceMaterial.create({
      data: {
        sparePartId: p.sparePartId,
        assetId: p.assetId,
        repairRequestId: p.repairRequestId ?? null,
        maintenanceTaskId: p.maintenanceTaskId ?? null,
        inventoryTransactionId: txn.id,
        quantity: p.quantity,
        unitPrice: price,
        totalCost: total,
      },
    });
  }
  // Linh kiện lắp vào máy: ghi ngày lắp để sau này tính được thời gian sử dụng
  let replaced = 0;
  if (p.assetId && rows[0].track_life) {
    const r = await installPart(tx, {
      sparePartId: p.sparePartId,
      assetId: p.assetId,
      quantity: p.quantity,
      installedAt: txn.createdAt,
      inventoryTransactionId: txn.id,
      repairRequestId: p.repairRequestId ?? null,
      maintenanceTaskId: p.maintenanceTaskId ?? null,
      replaceOld: p.replaceOld ?? true,
      userId: p.userId,
    });
    replaced = r.replaced;
  }
  return { txn, total, name: rows[0].name, unit: rows[0].unit, replaced };
}

/** Điều chỉnh tồn theo kiểm kê thực tế */
export async function adjustStock(tx: Tx, p: { sparePartId: number; actualQuantity: number; note: string; userId: number }) {
  if (p.actualQuantity < 0) throw badRequest("Tồn thực tế không được âm");
  const part = await tx.$queryRaw<{ qty: string; unit_price: string }[]>`
    SELECT quantity_on_hand::text qty, unit_price::text FROM spare_parts WHERE id = ${p.sparePartId} FOR UPDATE`;
  if (!part.length) throw notFound("Vật tư");
  const before = n(part[0].qty);
  const delta = p.actualQuantity - before;
  if (delta === 0) throw badRequest("Tồn thực tế bằng tồn trên sổ, không cần điều chỉnh");
  await tx.sparePart.update({ where: { id: p.sparePartId }, data: { quantityOnHand: p.actualQuantity } });
  return tx.inventoryTransaction.create({
    data: {
      code: await nextMonthlyCode(tx, "DC"),
      sparePartId: p.sparePartId,
      type: "ADJUST",
      quantity: delta,
      unitPrice: n(part[0].unit_price),
      totalAmount: Math.round(Math.abs(delta) * n(part[0].unit_price)),
      balanceBefore: before,
      balanceAfter: p.actualQuantity,
      note: p.note,
      performedById: p.userId,
    },
  });
}

/** Trả lại kho vật tư đã xuất cho phiếu (khi hủy phiếu / xuất nhầm) */
export async function returnMaterial(tx: Tx, materialId: number, userId: number, note: string) {
  const m = await tx.maintenanceMaterial.findUnique({ where: { id: materialId } });
  if (!m) throw notFound("Dòng vật tư");
  const rows = await tx.$queryRaw<{ before: string; after: string }[]>`
    UPDATE spare_parts SET quantity_on_hand = quantity_on_hand + ${m.quantity}, updated_at = now() WHERE id = ${m.sparePartId}
    RETURNING (quantity_on_hand - ${m.quantity})::text AS before, quantity_on_hand::text AS after`;
  await tx.inventoryTransaction.create({
    data: {
      code: await nextMonthlyCode(tx, "NK"),
      sparePartId: m.sparePartId,
      type: "IN",
      quantity: m.quantity,
      unitPrice: m.unitPrice,
      totalAmount: m.totalCost,
      balanceBefore: rows[0].before,
      balanceAfter: rows[0].after,
      assetId: m.assetId,
      repairRequestId: m.repairRequestId,
      maintenanceTaskId: m.maintenanceTaskId,
      note: `Trả lại kho: ${note}`,
      performedById: userId,
    },
  });
  // Bỏ lần lắp linh kiện của phiếu xuất này, mở lại cái cũ mà nó đã thay
  await undoInstall(tx, m.inventoryTransactionId);
  // Giữ phiếu xuất gốc trong lịch sử kho, chỉ bỏ dòng "vật tư đã dùng"
  await tx.maintenanceMaterial.delete({ where: { id: materialId } });
}
