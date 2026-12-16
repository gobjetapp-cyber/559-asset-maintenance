import { api, idParam, parseBody } from "@/lib/api";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { notFound } from "@/lib/errors";
import { toolSchema } from "@/lib/validators";

export const GET = api(["asset.view"], async ({ params }) => {
  const t = await prisma.tool.findUnique({ where: { id: idParam(params) } });
  if (!t) throw notFound("Công cụ dụng cụ");
  return t;
});

export const PATCH = api(["asset.edit"], async ({ req, params, user }) => {
  const id = idParam(params);
  const { clearReview, ...d } = await parseBody(req, toolSchema);
  const old = await prisma.tool.findUnique({ where: { id } });
  if (!old) throw notFound("Công cụ dụng cụ");
  const damagedQty = d.status === "DAMAGED" || d.status === "DISPOSED" ? Math.max(d.damagedQty, d.quantity) : Math.min(d.damagedQty, d.quantity);
  const t = await prisma.$transaction(async (tx) => {
    const t = await tx.tool.update({ where: { id }, data: { ...d, damagedQty: Math.min(damagedQty, d.quantity), ...(clearReview ? { needsReview: null } : {}) } });
    await audit(user, "TOOL_UPDATE", "Tool", id, `Sửa công cụ dụng cụ ${t.code} – ${t.name}`, old, t, tx);
    return t;
  });
  return { id: t.id };
});

export const DELETE = api(["asset.delete"], async ({ params, user }) => {
  const id = idParam(params);
  const old = await prisma.tool.findUnique({ where: { id } });
  if (!old) throw notFound("Công cụ dụng cụ");
  await prisma.$transaction(async (tx) => {
    await tx.tool.delete({ where: { id } });
    await audit(user, "TOOL_DELETE", "Tool", id, `Xóa công cụ dụng cụ ${old.code} – ${old.name}`, old, null, tx);
  });
  return { ok: true };
});
