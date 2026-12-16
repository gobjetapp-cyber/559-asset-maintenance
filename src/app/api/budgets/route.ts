import { api, parseBody } from "@/lib/api";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { budgetSchema } from "@/lib/validators";
import { money } from "@/lib/format";

export const GET = api(["cost.view"], async ({ req }) => {
  const year = Number(req.nextUrl.searchParams.get("year")) || new Date().getFullYear();
  const items = await prisma.budget.findMany({ where: { year }, orderBy: [{ categoryId: "asc" }, { month: "asc" }], include: { category: { select: { id: true, name: true } } } });
  return { year, items };
});

// Đặt ngân sách (năm hoặc tháng; toàn xưởng hoặc theo nhóm thiết bị). Đã có thì cập nhật.
export const PUT = api(["budget.manage"], async ({ req, user }) => {
  const d = await parseBody(req, budgetSchema);
  const scope = { year: d.year, month: d.month, categoryId: d.categoryId ?? null };
  const r = await prisma.$transaction(async (tx) => {
    const old = await tx.budget.findFirst({ where: scope });
    const b = old
      ? await tx.budget.update({ where: { id: old.id }, data: { amount: d.amount, note: d.note } })
      : await tx.budget.create({ data: { ...scope, amount: d.amount, note: d.note } });
    await audit(user, "BUDGET_SET", "Budget", b.id, `Ngân sách ${d.month ? `tháng ${d.month}/` : "năm "}${d.year}: ${money(d.amount)}`, old, d, tx);
    return b;
  });
  return { id: r.id };
});
