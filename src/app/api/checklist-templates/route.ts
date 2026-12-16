import { api, parseBody } from "@/lib/api";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { templateSchema } from "@/lib/validators";

export const GET = api(["catalog.manage", "plan.create", "plan.edit", "plan.view"], async ({ req }) => {
  const categoryId = Number(req.nextUrl.searchParams.get("categoryId")) || undefined;
  const items = await prisma.checklistTemplate.findMany({
    where: categoryId ? { categoryId } : undefined,
    orderBy: [{ category: { sortOrder: "asc" } }, { name: "asc" }],
    include: { category: { select: { id: true, name: true } }, items: { orderBy: { sortOrder: "asc" } } },
  });
  return { items };
});

export const POST = api(["catalog.manage"], async ({ req, user }) => {
  const d = await parseBody(req, templateSchema);
  const t = await prisma.checklistTemplate.create({
    data: {
      name: d.name, categoryId: d.categoryId, description: d.description, isActive: d.isActive ?? true,
      items: { create: d.items.map((it, i) => ({ ...it, sortOrder: i + 1 })) },
    },
  });
  await audit(user, "TEMPLATE_CREATE", "ChecklistTemplate", t.id, `Thêm mẫu checklist ${t.name}`, null, d);
  return { id: t.id };
});
