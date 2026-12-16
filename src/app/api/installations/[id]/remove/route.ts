import { api, idParam, parseBody } from "@/lib/api";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { badRequest } from "@/lib/errors";
import { removeInstallSchema } from "@/lib/validators";
import { removeInstallation } from "@/lib/part-install";
import { dayOnly } from "@/lib/schedule";

// Ghi tháo linh kiện ra khỏi máy (hỏng, bỏ không thay…). Ngày tháo là hôm nay thì lấy giờ hiện tại.
export const POST = api(["stock.out"], async ({ req, params, user }) => {
  const id = idParam(params);
  const d = await parseBody(req, removeInstallSchema);
  const today = dayOnly();
  if (d.removedAt.getTime() > today.getTime()) throw badRequest("Ngày tháo không được sau hôm nay");
  const at = d.removedAt.getTime() === today.getTime() ? new Date() : d.removedAt;
  await prisma.$transaction(async (tx) => {
    const r = await removeInstallation(tx, id, { removedAt: at, quantity: d.quantity, reason: d.reason });
    await audit(user, "PART_REMOVE", "SparePart", r.sparePartId, `Tháo linh kiện khỏi máy (lần lắp ${id}): ${d.reason}`, null, d, tx);
  });
  return { ok: true };
});
