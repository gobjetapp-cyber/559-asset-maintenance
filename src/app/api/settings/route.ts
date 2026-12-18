import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { badRequest } from "@/lib/errors";
import { api, parseBody } from "@/lib/api";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { getSettings, SETTING_DEFAULTS } from "@/lib/settings";
import { optText, reqNumber } from "@/lib/validators";
import { mailSender } from "@/lib/mail";

export const GET = api(["setting.manage", "backup.manage"], async () => ({ settings: await getSettings(), defaults: SETTING_DEFAULTS, mailSender: mailSender() }));

const schema = z.object({
  company_name: optText(200),
  hours_per_day: reqNumber("số giờ máy chạy mỗi ngày", { min: 1 }).refine((v) => v <= 24, "Số giờ máy chạy mỗi ngày tối đa 24"),
  cycles_per_day: reqNumber("số mẻ giặt mỗi ngày", { min: 0, int: true }),
  remind_days: reqNumber("số ngày nhắc trước", { min: 0, int: true }),
  labor_rate: reqNumber("đơn giá công", { min: 0 }),
  public_base_url: optText(300).refine((v) => !v || /^https?:\/\/[^\s]+$/i.test(v), "Địa chỉ phải bắt đầu bằng http:// hoặc https://"),
  backup_dir: optText(500),
  backup_keep_days: reqNumber("số ngày giữ bản sao lưu", { min: 1, int: true }),
  backup_hour: reqNumber("giờ sao lưu", { min: 0, int: true }).refine((v) => v <= 23, "Giờ sao lưu từ 0 đến 23"),
  mail_enabled: z.enum(["0", "1"]),
  mail_digest_hour: reqNumber("giờ gửi mail buổi sáng", { min: 0, int: true }).refine((v) => v <= 23, "Giờ gửi mail từ 0 đến 23"),
});

export const PATCH = api(["setting.manage"], async ({ req, user }) => {
  const d = await parseBody(req, schema);
  const old = await getSettings();
  if (d.backup_dir && d.backup_dir !== old.backup_dir) await checkWritable(d.backup_dir);
  const changed: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(d)) {
    let value = v == null ? "" : String(v);
    if (key === "public_base_url") value = value.replace(/\/+$/, "");
    if (String((old as Record<string, unknown>)[key] ?? "") === value) continue;
    changed[key] = value;
    await prisma.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
  }
  if (Object.keys(changed).length) await audit(user, "SETTING_UPDATE", "Setting", null, "Sửa cài đặt hệ thống", old, changed);
  return { settings: await getSettings() };
});

/** Thử ghi vào thư mục sao lưu để báo lỗi ngay khi anh nhập sai đường dẫn */
async function checkWritable(dir: string) {
  if (!path.isAbsolute(dir)) throw badRequest("Thư mục sao lưu phải là đường dẫn đầy đủ, ví dụ G:\\My Drive\\559-sao-luu");
  try {
    await mkdir(dir, { recursive: true });
    const f = path.join(dir, `.thu-ghi-${Date.now()}`);
    await writeFile(f, "ok");
    await rm(f, { force: true });
  } catch {
    throw badRequest(`Không ghi được vào thư mục “${dir}”. Kiểm tra lại đường dẫn hoặc Google Drive trên máy đã chạy chưa.`);
  }
}
