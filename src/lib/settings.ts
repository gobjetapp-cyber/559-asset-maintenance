import "server-only";
import { prisma } from "./db";

export const SETTING_DEFAULTS = {
  company_name: "Xưởng giặt 559",
  hours_per_day: 16,
  cycles_per_day: 18,
  remind_days: 3,
  labor_rate: 60000,
  public_base_url: "",
  backup_dir: "",
  backup_keep_days: 30,
  backup_hour: 2,
  mail_enabled: "1", // "1" = gửi mail thông báo, "0" = tắt
  mail_digest_hour: 7, // giờ gửi mail tổng hợp mỗi sáng
};
export type Settings = typeof SETTING_DEFAULTS;

export async function getSettings(): Promise<Settings> {
  const rows = await prisma.setting.findMany();
  const s: Record<string, unknown> = { ...SETTING_DEFAULTS };
  for (const r of rows) {
    const def = (SETTING_DEFAULTS as Record<string, unknown>)[r.key];
    s[r.key] = typeof def === "number" ? Number(r.value) || def : r.value;
  }
  return s as Settings;
}
