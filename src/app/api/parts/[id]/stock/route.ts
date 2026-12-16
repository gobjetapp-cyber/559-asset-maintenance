import { api, idParam, parseBody } from "@/lib/api";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertCan } from "@/lib/auth";
import { stockSchema } from "@/lib/validators";
import { adjustStock, stockIn, stockOut } from "@/lib/inventory";
import { num } from "@/lib/format";
import { dayOnly } from "@/lib/schedule";

// Nhập kho / xuất kho (không gắn phiếu) / điều chỉnh theo kiểm kê
export const POST = api(["stock.in", "stock.out", "stock.adjust"], async ({ req, params, user }) => {
  const id = idParam(params);
  const d = await parseBody(req, stockSchema);
  assertCan(user, d.type === "IN" ? "stock.in" : d.type === "OUT" ? "stock.out" : "stock.adjust");
  const t = await prisma.$transaction(async (tx) => {
    const r =
      d.type === "IN"
        ? await stockIn(tx, { sparePartId: id, quantity: d.quantity, unitPrice: d.unitPrice, supplierId: d.supplierId, note: d.note, userId: user.id, updatePrice: d.updatePrice })
        : d.type === "OUT"
          ? (await stockOut(tx, { sparePartId: id, quantity: d.quantity, assetId: d.assetId, note: d.note, userId: user.id, replaceOld: d.replaceOld })).txn
          : await adjustStock(tx, { sparePartId: id, actualQuantity: d.actualQuantity, note: d.note, userId: user.id });
    const code = r.code;
    // Xuất cho một máy (ngoài phiếu sửa chữa / bảo trì) → ghi chi phí vật tư cho máy đó
    if (d.type === "OUT" && d.assetId && Number(r.totalAmount) > 0)
      await tx.maintenanceCost.create({
        data: { assetId: d.assetId, source: "OTHER", category: "MATERIAL", amount: r.totalAmount, costDate: dayOnly(), description: `Xuất kho ${code}: ${d.note}`, isAuto: true, createdById: user.id },
      });
    const label = d.type === "IN" ? `Nhập ${num(d.quantity)}` : d.type === "OUT" ? `Xuất ${num(d.quantity)}` : `Kiểm kê: tồn thực tế ${num(d.actualQuantity)}`;
    await audit(user, "STOCK_" + d.type, "SparePart", id, `${label} – phiếu ${code}${d.note ? " – " + d.note : ""}`, null, d, tx);
    return r;
  });
  return { ok: true, code: t.code };
});
