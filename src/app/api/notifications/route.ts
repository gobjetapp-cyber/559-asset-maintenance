import { z } from "zod";
import { api, pageParams, parseBody } from "@/lib/api";
import { prisma } from "@/lib/db";
import { runAlerts } from "@/lib/alerts";

export const GET = api(null, async ({ req, user }) => {
  await runAlerts(); // tạo cảnh báo mới (tối đa 1 lần / 10 phút)
  const { skip, take, page, pageSize } = pageParams(req);
  const where = { userId: user.id, ...(req.nextUrl.searchParams.get("unread") === "1" ? { isRead: false } : {}) };
  const [total, items] = await Promise.all([
    prisma.notification.count({ where }),
    prisma.notification.findMany({ where, orderBy: { createdAt: "desc" }, skip, take }),
  ]);
  return { total, page, pageSize, items };
});

const schema = z.object({ ids: z.array(z.number().int()).optional(), all: z.boolean().optional() });
export const PATCH = api(null, async ({ req, user }) => {
  const d = await parseBody(req, schema);
  await prisma.notification.updateMany({
    where: { userId: user.id, isRead: false, ...(d.all ? {} : { id: { in: d.ids ?? [] } }) },
    data: { isRead: true },
  });
  return { ok: true };
});
