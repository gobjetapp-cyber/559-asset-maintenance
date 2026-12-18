import "server-only";
// Việc chạy ngầm trên máy xưởng (không cần ai mở phần mềm):
//  • cứ 10 phút quét lịch: sắp đến hạn / quá hạn bảo trì, vật tư sắp hết, vượt ngân sách → tạo thông báo trong app
//  • mỗi sáng (mặc định 7 giờ) gửi 1 mail tổng hợp cho từng người có email: việc của người đó hôm nay
import { prisma } from "./db";
import { runAlerts } from "./alerts";
import { addDays, dayOnly } from "./schedule";
import { getSettings } from "./settings";
import { backupDue } from "./backup-scheduler";
import { appBaseUrl, esc, mailEnabled, mailLayout, sendMail } from "./mail";
import { REPAIR_STATUS } from "./labels";

const CHECK_MS = 10 * 60_000;
const START_DELAY_MS = 90_000;
const LAST_KEY = "mail_last_digest_at";

const dmy = (d: Date) => d.toISOString().slice(0, 10).split("-").reverse().join("/");

type Section = { title: string; rows: { text: string; link?: string }[] };
export type Digest = { userId: number; email: string; fullName: string; sections: Section[] };

/** Soạn nội dung mail sáng cho từng người (chỉ người có email và có việc liên quan) */
export async function buildDigests(now = new Date()): Promise<Digest[]> {
  const today = dayOnly(now);
  const users = await prisma.user.findMany({
    where: { isActive: true, email: { contains: "@" } },
    select: { id: true, email: true, fullName: true, role: { select: { permissions: { select: { permission: { select: { code: true } } } } } } },
  });
  if (!users.length) return [];

  const tasks = await prisma.maintenanceTask.findMany({
    where: { status: { in: ["PENDING", "IN_PROGRESS"] }, dueDate: { lte: addDays(today, 30) } },
    include: { plan: { select: { title: true, remindDaysBefore: true } }, asset: { select: { code: true, name: true } } },
    orderBy: { dueDate: "asc" },
  });
  const dueTasks = tasks.filter((t) => t.dueDate <= addDays(today, t.plan.remindDaysBefore));
  const repairs = await prisma.repairRequest.findMany({
    where: { status: { in: ["NEW", "WAITING_ACCEPT", "IN_PROGRESS", "WAITING_PARTS", "WAITING_ACCEPTANCE"] } },
    select: { id: true, code: true, status: true, technicianId: true, asset: { select: { code: true } }, description: true },
    orderBy: { createdAt: "asc" },
  });
  const low = await prisma.$queryRaw<{ id: number; name: string; qty: string; min: string; unit: string }[]>`
    SELECT id, name, quantity_on_hand::text qty, min_quantity::text min, unit FROM spare_parts
    WHERE is_active AND quantity_on_hand <= min_quantity ORDER BY name`;
  const monthStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));

  const out: Digest[] = [];
  for (const u of users) {
    const perms = new Set(u.role.permissions.map((p) => p.permission.code));
    const manager = perms.has("plan.approve");
    const sections: Section[] = [];

    const mine = dueTasks.filter((t) => manager || t.assigneeId === u.id);
    const overdue = mine.filter((t) => t.dueDate < today);
    const soon = mine.filter((t) => t.dueDate >= today);
    const taskRow = (t: (typeof mine)[number]) => ({ text: `${t.asset.code} – ${t.plan.title} (hạn ${dmy(t.dueDate)})`, link: `/viec-bao-tri/${t.id}` });
    if (overdue.length) sections.push({ title: `Quá hạn bảo trì (${overdue.length})`, rows: overdue.map(taskRow) });
    if (soon.length) sections.push({ title: `Sắp đến hạn bảo trì (${soon.length})`, rows: soon.map(taskRow) });

    const rep = repairs.filter(
      (r) =>
        (perms.has("repair.accept") && (r.status === "NEW" || r.status === "WAITING_ACCEPT")) ||
        (perms.has("repair.approve") && r.status === "WAITING_ACCEPTANCE") ||
        ((r.status === "IN_PROGRESS" || r.status === "WAITING_PARTS") && (r.technicianId === u.id || perms.has("repair.approve"))),
    );
    if (rep.length)
      sections.push({
        title: `Phiếu sửa chữa chưa xong (${rep.length})`,
        rows: rep.map((r) => ({ text: `${r.code} – máy ${r.asset.code}: ${REPAIR_STATUS[r.status].label} – ${r.description.slice(0, 80)}`, link: `/sua-chua/${r.id}` })),
      });

    if (low.length && (perms.has("stock.in") || perms.has("part.manage")))
      sections.push({
        title: `Vật tư sắp hết (${low.length})`,
        rows: low.map((p) => ({ text: `${p.name}: còn ${Number(p.qty).toLocaleString("vi-VN")} ${p.unit} (tối thiểu ${Number(p.min).toLocaleString("vi-VN")})`, link: `/vat-tu/${p.id}` })),
      });

    if (perms.has("budget.manage") || perms.has("cost.view")) {
      const b = await prisma.notification.findFirst({ where: { userId: u.id, type: "BUDGET", createdAt: { gte: monthStart } }, orderBy: { createdAt: "desc" } });
      if (b) sections.push({ title: "Ngân sách", rows: [{ text: `${b.title}${b.message ? ` – ${b.message}` : ""}`, link: b.link ?? undefined }] });
    }

    if (sections.length) out.push({ userId: u.id, email: u.email!, fullName: u.fullName, sections });
  }
  return out;
}

export function renderDigest(d: Digest, base: string, now = new Date()) {
  const title = `Việc bảo trì – sửa chữa ngày ${now.toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}`;
  const url = (l?: string) => (base && l ? base + l : null);
  const html = d.sections
    .map((s) => {
      const items = s.rows
        .map((r) => {
          const u = url(r.link);
          return `<li style="margin:3px 0">${u ? `<a href="${esc(u)}" style="color:#1d4ed8">${esc(r.text)}</a>` : esc(r.text)}</li>`;
        })
        .join("");
      return `<h3 style="font-size:15px;margin:14px 0 6px">${esc(s.title)}</h3><ul style="margin:0;padding-left:20px">${items}</ul>`;
    })
    .join("");
  const text = d.sections.map((s) => `${s.title}\n${s.rows.map((r) => `- ${r.text}${url(r.link) ? ` (${url(r.link)})` : ""}`).join("\n")}`).join("\n\n");
  return {
    subject: `[559] ${title}`,
    text: `Chào ${d.fullName},\n\n${text}${base ? `\n\nMở phần mềm: ${base}` : ""}`,
    html: mailLayout(title, `<p>Chào ${esc(d.fullName)},</p>${html}`, base || null),
  };
}

/** Gửi mail sáng cho mọi người. Trả về số mail đã gửi. */
export async function sendDigests(now = new Date()) {
  await runAlerts(true);
  const list = await buildDigests(now);
  const base = await appBaseUrl();
  let sent = 0;
  for (const d of list) {
    try {
      await sendMail({ to: [d.email], ...renderDigest(d, base, now) });
      sent++;
    } catch (e) {
      console.error(`[mail sáng] lỗi gửi cho người dùng #${d.userId}:`, e instanceof Error ? e.message : e);
    }
  }
  return { sent, people: list.length };
}

let started = false;
export function startAlertScheduler() {
  if (started) return;
  started = true;
  const tick = async () => {
    try {
      await runAlerts(); // tạo thông báo trong app dù không ai mở phần mềm (tối đa 1 lần / 10 phút)
      if (!(await mailEnabled())) return;
      const s = await getSettings();
      const raw = (s as Record<string, unknown>)[LAST_KEY];
      const last = raw ? new Date(String(raw)) : null;
      const now = new Date();
      if (!last) {
        // Lần đầu bật: không gửi ngay, đợi tới giờ gửi sáng hôm sau
        await prisma.setting.upsert({ where: { key: LAST_KEY }, create: { key: LAST_KEY, value: now.toISOString() }, update: { value: now.toISOString() } });
        return;
      }
      if (!backupDue(now, last, Number(s.mail_digest_hour))) return;
      // Ghi mốc trước khi gửi: lỗi giữa chừng cũng không gửi lặp nhiều lần trong ngày
      await prisma.setting.upsert({ where: { key: LAST_KEY }, create: { key: LAST_KEY, value: now.toISOString() }, update: { value: now.toISOString() } });
      const r = await sendDigests(now);
      console.log(`[mail sáng] đã gửi ${r.sent}/${r.people} mail`);
    } catch (e) {
      console.error("[nhắc việc] lỗi:", e instanceof Error ? e.message : e);
    }
  };
  setTimeout(() => {
    void tick();
    setInterval(() => void tick(), CHECK_MS).unref?.();
  }, START_DELAY_MS).unref?.();
}
