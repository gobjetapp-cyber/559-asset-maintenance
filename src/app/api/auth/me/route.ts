import { api } from "@/lib/api";
import { prisma } from "@/lib/db";
import { runAlerts } from "@/lib/alerts";

export const GET = api(null, async ({ user }) => {
  await runAlerts().catch((e) => console.error("[ALERTS]", e));
  const unread = await prisma.notification.count({ where: { userId: user.id, isRead: false } });
  return { user, unread };
});
