import { z } from "zod";
import { api, idParam, parseBody } from "@/lib/api";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { conflict, notFound } from "@/lib/errors";
import { returnMaterial, stockOut } from "@/lib/inventory";
import { reqId, reqNumber } from "@/lib/validators";

const schema = z.object({ sparePartId: reqId("vật tư"), quantity: reqNumber("số lượng", { gt0: true }) });
const WORKING = ["IN_PROGRESS", "WAITING_PARTS"];

// Xuất vật tư cho phiếu sửa chữa (tự trừ tồn, không cho xuất quá tồn)
export const POST = api(["stock.out"], async ({ req, params, user }) => {
  const id = idParam(params);
  const d = await parseBody(req, schema);
  const r = await prisma.repairRequest.findUnique({ where: { id } });
  if (!r) throw notFound("Phiếu sửa chữa");
  if (!WORKING.includes(r.status)) throw conflict("Chỉ xuất vật tư khi phiếu đang xử lý");
  await prisma.$transaction(async (tx) => {
    const o = await stockOut(tx, { ...d, userId: user.id, assetId: r.assetId, repairRequestId: id, note: `Xuất cho sửa chữa ${r.code}` });
    await audit(user, "STOCK_OUT", "SparePart", d.sparePartId, `Xuất ${d.quantity} ${o.unit} ${o.name} cho phiếu ${r.code}`, null, d, tx);
  });
  return { ok: true };
});

export const DELETE = api(["stock.out"], async ({ req, params, user }) => {
  const id = idParam(params);
  const materialId = Number(req.nextUrl.searchParams.get("materialId"));
  const r = await prisma.repairRequest.findUnique({ where: { id } });
  if (!r) throw notFound("Phiếu sửa chữa");
  if (!WORKING.includes(r.status)) throw conflict("Phiếu không còn ở bước xử lý, không trả vật tư được");
  const m = await prisma.maintenanceMaterial.findFirst({ where: { id: materialId, repairRequestId: id } });
  if (!m) throw notFound("Dòng vật tư");
  await prisma.$transaction(async (tx) => {
    await returnMaterial(tx, m.id, user.id, `xuất thừa cho ${r.code}`);
    await audit(user, "STOCK_RETURN", "SparePart", m.sparePartId, `Trả lại kho ${m.quantity} từ phiếu ${r.code}`, null, null, tx);
  });
  return { ok: true };
});
