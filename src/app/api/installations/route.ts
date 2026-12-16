import { api, parseBody } from "@/lib/api";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { badRequest, notFound } from "@/lib/errors";
import { installSchema } from "@/lib/validators";
import { installPart, listInstallations } from "@/lib/part-install";
import { averageLife } from "@/lib/part-life";
import { installWhere } from "@/lib/install-query";

// Linh kiện đang lắp / đã thay trên máy, kèm thời gian đã dùng
export const GET = api(["part.view"], async ({ req }) => {
  const sp = req.nextUrl.searchParams;
  let items = await listInstallations(installWhere(sp));
  if (sp.get("due") === "1") items = items.filter((i) => i.state === "SOON" || i.state === "OVER");
  const removed = items.filter((i) => i.removedAt);
  return {
    items,
    openCount: items.length - removed.length,
    dueCount: items.filter((i) => !i.removedAt && (i.state === "SOON" || i.state === "OVER")).length,
    average: averageLife(removed),
  };
});

// Ghi nhận linh kiện đang lắp sẵn trên máy (lắp từ trước, không trừ kho)
export const POST = api(["stock.out"], async ({ req, user }) => {
  const d = await parseBody(req, installSchema);
  if (d.installedAt.getTime() > Date.now()) throw badRequest("Ngày lắp không được sau hôm nay");
  const [part, asset] = await Promise.all([
    prisma.sparePart.findUnique({ where: { id: d.sparePartId } }),
    prisma.asset.findUnique({ where: { id: d.assetId }, select: { id: true, code: true } }),
  ]);
  if (!part) throw notFound("Vật tư");
  if (!asset) throw notFound("Máy");
  const r = await prisma.$transaction(async (tx) => {
    if (!part.trackLife) await tx.sparePart.update({ where: { id: part.id }, data: { trackLife: true } });
    const x = await installPart(tx, { ...d, replaceOld: false, note: d.note ?? "Đang lắp sẵn trên máy", userId: user.id });
    await audit(user, "PART_INSTALL", "SparePart", part.id, `Ghi nhận ${part.code} đang lắp trên máy ${asset.code} từ ${d.installedAt.toISOString().slice(0, 10)}`, null, d, tx);
    return x.installation;
  });
  return { id: r.id };
});
