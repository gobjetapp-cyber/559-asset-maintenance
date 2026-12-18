import { z } from "zod";
import { api, parseBody } from "@/lib/api";
import { prisma } from "@/lib/db";
import { pushKeys } from "@/lib/push";

// Khóa công khai để trình duyệt đăng ký + số thiết bị của tôi đã bật
export const GET = api(null, async ({ user }) => {
  const devices = await prisma.pushSubscription.count({ where: { userId: user.id } });
  return { publicKey: pushKeys().publicKey, devices };
});

const sub = z.object({
  endpoint: z.string().url().max(2000),
  keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(4).max(100) }),
});

// Bật nhận thông báo trên thiết bị này (thiết bị đã có thì chuyển sang người đang đăng nhập)
export const POST = api(null, async ({ req, user }) => {
  const d = await parseBody(req, sub);
  const ua = (req.headers.get("user-agent") ?? "").slice(0, 300) || null;
  await prisma.pushSubscription.upsert({
    where: { endpoint: d.endpoint },
    create: { userId: user.id, endpoint: d.endpoint, p256dh: d.keys.p256dh, auth: d.keys.auth, userAgent: ua },
    update: { userId: user.id, p256dh: d.keys.p256dh, auth: d.keys.auth, userAgent: ua },
  });
  return { ok: true };
});

// Tắt trên thiết bị này
export const DELETE = api(null, async ({ req, user }) => {
  const d = await parseBody(req, z.object({ endpoint: z.string().max(2000) }));
  await prisma.pushSubscription.deleteMany({ where: { endpoint: d.endpoint, userId: user.id } });
  return { ok: true };
});
