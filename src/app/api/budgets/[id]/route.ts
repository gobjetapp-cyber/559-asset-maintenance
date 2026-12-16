import { api, idParam } from "@/lib/api";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { notFound } from "@/lib/errors";

export const DELETE = api(["budget.manage"], async ({ params, user }) => {
  const id = idParam(params);
  const b = await prisma.budget.findUnique({ where: { id } });
  if (!b) throw notFound("Ngân sách");
  await prisma.$transaction(async (tx) => {
    await tx.budget.delete({ where: { id } });
    await audit(user, "BUDGET_DELETE", "Budget", id, `Xóa ngân sách ${b.month ? `tháng ${b.month}/` : "năm "}${b.year}`, b, null, tx);
  });
  return { ok: true };
});
