import { z } from "zod";
import { api, idParam, parseBody } from "@/lib/api";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { conflict, notFound } from "@/lib/errors";
import { returnMaterial, stockOut } from "@/lib/inventory";
import { reqId, reqNumber } from "@/lib/validators";

const schema = z.object({ sparePartId: reqId("vật tư"), quantity: reqNumber("số lượng", { gt0: true }) });

// Xuất vật tư dùng cho việc bảo trì (tự trừ tồn)
export const POST = api(["stock.out"], async ({ req, params, user }) => {
  const id = idParam(params);
  const d = await parseBody(req, schema);
  const t = await prisma.maintenanceTask.findUnique({ where: { id } });
  if (!t) throw notFound("Việc bảo trì");
  if (t.status !== "IN_PROGRESS") throw conflict("Chỉ xuất vật tư khi việc đang thực hiện");
  await prisma.$transaction(async (tx) => {
    const r = await stockOut(tx, { ...d, userId: user.id, assetId: t.assetId, maintenanceTaskId: id, note: `Xuất cho bảo trì ${t.code}` });
    await audit(user, "STOCK_OUT", "SparePart", d.sparePartId, `Xuất ${d.quantity} ${r.unit} ${r.name} cho bảo trì ${t.code}`, null, d, tx);
  });
  return { ok: true };
});

export const DELETE = api(["stock.out"], async ({ req, params, user }) => {
  const id = idParam(params);
  const materialId = Number(req.nextUrl.searchParams.get("materialId"));
  const t = await prisma.maintenanceTask.findUnique({ where: { id } });
  if (!t) throw notFound("Việc bảo trì");
  if (t.status !== "IN_PROGRESS") throw conflict("Việc đã kết thúc, không trả vật tư được");
  const m = await prisma.maintenanceMaterial.findFirst({ where: { id: materialId, maintenanceTaskId: id } });
  if (!m) throw notFound("Dòng vật tư");
  await prisma.$transaction(async (tx) => {
    await returnMaterial(tx, m.id, user.id, `xuất thừa cho ${t.code}`);
    await audit(user, "STOCK_RETURN", "SparePart", m.sparePartId, `Trả lại kho ${m.quantity} từ bảo trì ${t.code}`, null, null, tx);
  });
  return { ok: true };
});
