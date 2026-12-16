import { api, pageParams } from "@/lib/api";
import { prisma } from "@/lib/db";
import { badRequest } from "@/lib/errors";

// Nhật ký thao tác: ai làm gì, lúc nào, dữ liệu trước – sau
export const GET = api(["audit.view"], async ({ req }) => {
  const sp = req.nextUrl.searchParams;
  const { skip, take, page, pageSize } = pageParams(req);
  const and: object[] = [];
  const q = sp.get("q")?.trim();
  if (q) and.push({ OR: [{ description: { contains: q, mode: "insensitive" } }, { entityId: q }] });
  const userId = Number(sp.get("userId"));
  if (userId) and.push({ userId });
  if (sp.get("action")) and.push({ action: sp.get("action") });
  if (sp.get("entityType")) and.push({ entityType: sp.get("entityType") });
  const day = (s: string | null, end = false) => {
    if (!s) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw badRequest("Ngày không hợp lệ");
    // Ngày theo giờ Việt Nam (UTC+7)
    const d = new Date(`${s}T00:00:00+07:00`);
    if (end) d.setUTCDate(d.getUTCDate() + 1);
    return d;
  };
  const from = day(sp.get("from"));
  const to = day(sp.get("to"), true);
  if (from || to) and.push({ createdAt: { ...(from && { gte: from }), ...(to && { lt: to }) } });
  const where = { AND: and };
  const [total, rows, actions, types] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({ where, skip, take, orderBy: { id: "desc" }, include: { user: { select: { fullName: true, username: true } } } }),
    prisma.auditLog.findMany({ distinct: ["action"], select: { action: true }, orderBy: { action: "asc" } }),
    prisma.auditLog.findMany({ distinct: ["entityType"], where: { entityType: { not: null } }, select: { entityType: true }, orderBy: { entityType: "asc" } }),
  ]);
  return {
    total, page, pageSize,
    items: rows.map((r) => ({ ...r, id: String(r.id) })),
    actions: actions.map((a) => a.action),
    entityTypes: types.map((t) => t.entityType),
  };
});
