import "server-only";
// Gửi mail thông báo qua Gmail (hoặc máy chủ SMTP khác).
// Tài khoản gửi nằm trong file .env (không lưu trong cơ sở dữ liệu, không đưa lên GitHub):
//   SMTP_USER=<địa chỉ Gmail dùng để gửi>
//   SMTP_PASS=<mật khẩu ứng dụng 16 ký tự của Google>
//   (tùy chọn) SMTP_HOST=smtp.gmail.com  SMTP_PORT=465  MAIL_FROM_NAME=559 Bảo trì
//   (tùy chọn) MAIL_LINK_URL=https://... địa chỉ mở phần mềm từ mọi nơi, gắn vào nút "Mở phần mềm" trong mail
// File .env được đọc lại mỗi lần gửi, nên chạy CAI-MAIL.bat xong là dùng được ngay, không cần khởi động lại.
import { readFileSync } from "node:fs";
import path from "node:path";
import { parse } from "dotenv";
import nodemailer from "nodemailer";
import { prisma } from "./db";
import { getSettings } from "./settings";

type MailConfig = { host: string; port: number; user: string; pass: string; fromName: string };

function readConfig(): MailConfig | null {
  let file: Record<string, string> = {};
  try {
    file = parse(readFileSync(path.join(process.cwd(), ".env")));
  } catch {
    // không có file .env → dùng biến môi trường
  }
  const get = (k: string) => (file[k] ?? process.env[k] ?? "").trim();
  const user = get("SMTP_USER");
  const pass = get("SMTP_PASS").replace(/\s+/g, ""); // mật khẩu ứng dụng Google hay được chép kèm dấu cách
  if (!user || !pass) return null;
  return { host: get("SMTP_HOST") || "smtp.gmail.com", port: Number(get("SMTP_PORT")) || 465, user, pass, fromName: get("MAIL_FROM_NAME") || "559 Bảo trì" };
}

/** Đã cài tài khoản gửi mail chưa (trả về địa chỉ gửi, không bao giờ trả mật khẩu) */
export function mailSender(): string | null {
  return readConfig()?.user ?? null;
}

export type MailMessage = { to: string[]; subject: string; text: string; html: string };

/** Gửi 1 mail. Lỗi thì ném ra để người gọi ghi nhật ký. */
export async function sendMail(m: MailMessage) {
  const c = readConfig();
  if (!c) throw new Error("Chưa cài tài khoản gửi mail (chạy CAI-MAIL.bat trên máy xưởng)");
  const to = [...new Set(m.to.map((x) => x.trim()).filter(Boolean))];
  if (!to.length) return;
  const t = nodemailer.createTransport({ host: c.host, port: c.port, secure: c.port === 465, auth: { user: c.user, pass: c.pass } });
  // Gửi từng người (không lộ địa chỉ mail của người khác)
  for (const addr of to) await t.sendMail({ from: { name: c.fromName, address: c.user }, to: addr, subject: m.subject, text: m.text, html: m.html });
}

/** Có gửi mail không: đã bật trong cài đặt và đã có tài khoản gửi */
export async function mailEnabled() {
  const s = await getSettings();
  return String(s.mail_enabled) !== "0" && !!readConfig();
}

/**
 * Địa chỉ mở phần mềm để gắn link trong mail ("" nếu chưa có). Ưu tiên MAIL_LINK_URL trong .env
 * (mở được cả ngoài xưởng, ví dụ địa chỉ Tailscale Funnel), sau đó tới địa chỉ in tem QR trong Cài đặt.
 */
export async function appBaseUrl() {
  const s = await getSettings();
  let fromEnv = process.env.MAIL_LINK_URL ?? "";
  try {
    fromEnv = parse(readFileSync(path.join(process.cwd(), ".env")))["MAIL_LINK_URL"] ?? fromEnv;
  } catch {
    // không có file .env
  }
  return (fromEnv.trim() || String(s.public_base_url || "").trim() || process.env.PUBLIC_BASE_URL?.trim() || "").replace(/\/+$/, "");
}

export const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);

/** Khung mail chung: tiêu đề, nội dung, nút mở phần mềm */
export function mailLayout(title: string, bodyHtml: string, link: string | null) {
  return `<div style="font-family:Arial,sans-serif;font-size:14px;color:#0f172a;max-width:640px">
<div style="background:#0b2447;color:#fff;padding:12px 16px;border-radius:8px 8px 0 0;font-weight:bold">559 ASSET &amp; MAINTENANCE</div>
<div style="border:1px solid #e2e8f0;border-top:0;padding:16px;border-radius:0 0 8px 8px">
<h2 style="font-size:17px;margin:0 0 12px">${esc(title)}</h2>
${bodyHtml}
${link ? `<p style="margin-top:16px"><a href="${esc(link)}" style="background:#2563eb;color:#fff;padding:9px 16px;border-radius:6px;text-decoration:none">Mở phần mềm</a></p>` : ""}
<p style="color:#64748b;font-size:12px;margin-top:16px">Mail tự động từ phần mềm bảo trì Xưởng giặt 559. Không cần trả lời mail này.</p>
</div></div>`;
}

// Loại thông báo gửi mail NGAY (còn lại chỉ có trong mail tổng hợp buổi sáng)
const IMMEDIATE = new Set(["REPAIR_NEW", "REPAIR_ACCEPTANCE", "REPAIR_STATUS", "REPAIR_PARTS", "PLAN_APPROVAL", "PLAN_APPROVED"]);

/** Gửi mail ngay cho thông báo quan trọng. Không bao giờ ném lỗi (không làm hỏng thao tác chính). */
export async function mailForNotification(userIds: number[], n: { type: string; title: string; message?: string; link?: string }) {
  try {
    if (!IMMEDIATE.has(n.type) || !userIds.length || !(await mailEnabled())) return;
    const users = await prisma.user.findMany({ where: { id: { in: userIds }, isActive: true, email: { not: null } }, select: { email: true } });
    const to = users.map((u) => u.email!).filter((e) => e.includes("@"));
    if (!to.length) return;
    const base = await appBaseUrl();
    const link = base && n.link ? base + n.link : null;
    await sendMail({
      to,
      subject: `[559] ${n.title}`,
      text: `${n.title}\n${n.message ?? ""}${link ? `\n\nMở phần mềm: ${link}` : ""}`,
      html: mailLayout(n.title, n.message ? `<p>${esc(n.message)}</p>` : "", link),
    });
  } catch (e) {
    console.error("[mail] lỗi gửi mail thông báo:", e instanceof Error ? e.message : e);
  }
}
