import { api, idParam, parseBody } from "@/lib/api";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { conflict, notFound } from "@/lib/errors";
import { costSchema } from "@/lib/validators";
import { money } from "@/lib/format";

async function manualCost(id: number) {
  const c = await prisma.maintenanceCost.findUnique({ where: { id } });
  if (!c) throw notFound("Khoản chi phí");
  if (c.isAuto) throw conflict("Chi phí này do hệ thống tự ghi từ phiếu sửa chữa / bảo trì / xuất kho. Hãy sửa ở phiếu gốc.");
  return c;
}

export const PATCH = api(["cost.manage"], async ({ req, params, user }) => {
  const id = idParam(params);
  const d = await parseBody(req, costSchema);
  const old = await manualCost(id);
  await prisma.$transaction(async (tx) => {
    await tx.maintenanceCost.update({ where: { id }, data: d });
    await audit(user, "COST_UPDATE", "MaintenanceCost", id, `Sửa chi phí: ${d.description}`, old, d, tx);
  });
  return { id };
});

export const DELETE = api(["cost.manage"], async ({ params, user }) => {
  const id = idParam(params);
  const old = await manualCost(id);
  await prisma.$transaction(async (tx) => {
    await tx.maintenanceCost.delete({ where: { id } });
    await audit(user, "COST_DELETE", "MaintenanceCost", id, `Xóa chi phí ${money(Number(old.amount))}: ${old.description}`, old, null, tx);
  });
  return { ok: true };
});
