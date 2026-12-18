import "server-only";
// Thông báo đẩy (Web Push): hiện ra ở màn hình điện thoại / máy tính kể cả khi không mở phần mềm.
// Khóa VAPID tự tạo lần đầu, lưu ở file .push-keys.json cạnh .env (không đưa lên git).
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { generateVAPIDKeys, sendNotification } from "web-push";
import { prisma } from "./db";
import { appBaseUrl } from "./mail";

type Keys = { publicKey: string; privateKey: string };
let keys: Keys | null = null;

export function pushKeys(): Keys {
  if (keys) return keys;
  const file = path.join(process.cwd(), ".push-keys.json");
  if (existsSync(file)) {
    keys = JSON.parse(readFileSync(file, "utf8")) as Keys;
  } else {
    const k = generateVAPIDKeys();
    try {
      writeFileSync(file, JSON.stringify(k, null, 2), { encoding: "utf8", flag: "wx" });
      keys = k;
    } catch {
      keys = JSON.parse(readFileSync(file, "utf8")) as Keys; // chỗ khác vừa tạo trước
    }
  }
  return keys;
}

async function subject() {
  const base = await appBaseUrl();
  return base.startsWith("https://") ? base : "mailto:bao-tri@559.local";
}

export type PushPayload = { title: string; body?: string; link?: string; tag?: string };

/** Gửi tới mọi thiết bị đã bật của các người dùng; thiết bị đã hủy (404/410) thì xóa. Không bao giờ ném lỗi. */
export async function sendPush(userIds: number[], p: PushPayload) {
  try {
    if (!userIds.length) return 0;
    const subs = await prisma.pushSubscription.findMany({ where: { userId: { in: userIds }, user: { isActive: true } } });
    if (!subs.length) return 0;
    const k = pushKeys();
    const vapidDetails = { subject: await subject(), publicKey: k.publicKey, privateKey: k.privateKey };
    const body = JSON.stringify({ title: p.title, body: p.body ?? "", link: p.link ?? "/thong-bao", tag: p.tag });
    let sent = 0;
    await Promise.all(
      subs.map(async (s) => {
        try {
          await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, { vapidDetails, TTL: 24 * 3600, urgency: "high" });
          sent++;
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode;
          if (code === 404 || code === 410) await prisma.pushSubscription.delete({ where: { id: s.id } }).catch(() => {});
          else console.error("[push] gửi lỗi", code ?? "", (e as Error).message);
        }
      }),
    );
    return sent;
  } catch (e) {
    console.error("[push] lỗi", e);
    return 0;
  }
}
