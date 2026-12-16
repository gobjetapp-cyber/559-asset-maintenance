import { api, idParam, parseBody } from "@/lib/api";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { notFound } from "@/lib/errors";
import { templateSchema } from "@/lib/validators";

export const PUT = api(["catalog.manage"], async ({ req, params, user }) => {
  const id = idParam(params);
  const d = await parseBody(req, templateSchema);
  const old = await prisma.checklistTemplate.findUnique({ where: { id }, include: { items: true } });
  if (!old) throw notFound("Mẫu checklist");
  await prisma.$transaction(async (tx) => {
    await tx.checklistTemplateItem.deleteMany({ where: { templateId: id } });
    await tx.checklistTemplate.update({
      where: { id },
      data: {
        name: d.name, categoryId: d.categoryId, description: d.description, isActive: d.isActive ?? true,
        items: { create: d.items.map((it, i) => ({ ...it, sortOrder: i + 1 })) },
      },
    });
    await audit(user, "TEMPLATE_UPDATE", "ChecklistTemplate", id, `Sửa mẫu checklist ${d.name}`, old, d, tx);
  });
  return { id };
});

export const DELETE = api(["catalog.manage"], async ({ params, user }) => {
  const id = idParam(params);
  const old = await prisma.checklistTemplate.findUnique({ where: { id } });
  if (!old) throw notFound("Mẫu checklist");
  await prisma.checklistTemplate.delete({ where: { id } });
  await audit(user, "TEMPLATE_DELETE", "ChecklistTemplate", id, `Xóa mẫu checklist ${old.name}`, old, null);
  return { ok: true };
});
