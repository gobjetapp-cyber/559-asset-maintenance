import { api } from "@/lib/api";
import { audit } from "@/lib/audit";
import { backupStatus, listBackups, runBackup } from "@/lib/backup";
import { getSettings } from "@/lib/settings";

export const GET = api(["backup.manage"], async () => {
  const [status, files, s] = await Promise.all([backupStatus(), listBackups(), getSettings()]);
  // Quá 30 tiếng chưa có bản sao lưu nào → cảnh báo
  const stale = !status.lastAt || Date.now() - new Date(status.lastAt).getTime() > 30 * 3600_000;
  return { status, files, keepDays: s.backup_keep_days, hour: s.backup_hour, stale };
});

// Sao lưu ngay
export const POST = api(["backup.manage"], async ({ user }) => {
  const r = await runBackup();
  await audit(user, "BACKUP_RUN", "Backup", r.file, `Sao lưu dữ liệu ${r.file}`, null, r);
  return r;
});
