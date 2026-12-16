import { api, idParam, parseBody } from "@/lib/api";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { conflict, notFound } from "@/lib/errors";
import { partSchema } from "@/lib/validators";

export const GET = api(["part.view"], async ({ params }) => {
  const id = idParam(params);
  const part = await prisma.sparePart.findUnique({
    where: { id },
    include: { supplier: { select: { id: true, name: true } }, assets: { include: { asset: { select: { id: true, code: true, name: true } } } } },
  });
  if (!part) throw notFound("Vật tư");
  const [txns, monthly] = await Promise.all([
    prisma.inventoryTransaction.findMany({
      where: { sparePartId: id },
      orderBy: { createdAt: "desc" },
      take: 200,
      include: {
        performedBy: { select: { fullName: true } }, supplier: { select: { name: true } }, asset: { select: { id: true, code: true } },
        repairRequest: { select: { id: true, code: true } }, maintenanceTask: { select: { id: true, code: true } },
      },
    }),
    // Lượng xuất dùng 12 tháng gần nhất
    prisma.$queryRaw<{ m: string; qty: string; amount: string }[]>`
      SELECT to_char(date_trunc('month', created_at AT TIME ZONE 'Asia/Ho_Chi_Minh'), 'YYYY-MM') m,
             SUM(-quantity)::text qty, SUM(total_amount)::text amount
      FROM inventory_transactions
      WHERE spare_part_id = ${id} AND type = 'OUT' AND created_at >= now() - interval '12 months'
      GROUP BY 1 ORDER BY 1`,
  ]);
  return { part: { ...part, isLow: Number(part.quantityOnHand) <= Number(part.minQuantity) }, txns, monthly: monthly.map((r) => ({ month: r.m, qty: Number(r.qty), amount: Number(r.amount) })) };
});

export const PATCH = api(["part.manage"], async ({ req, params, user }) => {
  const id = idParam(params);
  const d = await parseBody(req, partSchema);
  const old = await prisma.sparePart.findUnique({ where: { id } });
  if (!old) throw notFound("Vật tư");
  const { assetIds, openingQuantity: _o, ...rest } = d;
  void _o;
  await prisma.$transaction(async (tx) => {
    await tx.sparePartAsset.deleteMany({ where: { sparePartId: id } });
    // Tồn kho chỉ đổi qua phiếu nhập/xuất/kiểm kê, không sửa trực tiếp ở đây
    await tx.sparePart.update({ where: { id }, data: { ...rest, code: rest.code.toUpperCase(), assets: { create: assetIds.map((assetId) => ({ assetId })) } } });
    await audit(user, "PART_UPDATE", "SparePart", id, `Sửa vật tư ${old.code}`, old, d, tx);
  });
  return { id };
});

export const DELETE = api(["part.manage"], async ({ params, user }) => {
  const id = idParam(params);
  const p = await prisma.sparePart.findUnique({ where: { id }, include: { _count: { select: { transactions: true } } } });
  if (!p) throw notFound("Vật tư");
  if (p._count.transactions > 0) throw conflict("Vật tư đã có lịch sử nhập/xuất, không xóa được. Hãy bỏ chọn “Đang sử dụng” để ngừng dùng.");
  await prisma.$transaction(async (tx) => {
    await tx.sparePart.delete({ where: { id } });
    await audit(user, "PART_DELETE", "SparePart", id, `Xóa vật tư ${p.code} – ${p.name}`, p, null, tx);
  });
  return { ok: true };
});
