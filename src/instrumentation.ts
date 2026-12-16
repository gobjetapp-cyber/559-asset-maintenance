// Chạy 1 lần khi máy chủ khởi động: bật lịch tự sao lưu hằng đêm.
// Tắt bằng biến môi trường BACKUP_AUTO=off (ví dụ khi đang phát triển).
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.BACKUP_AUTO === "off") return;
  const { startBackupScheduler } = await import("./lib/backup-scheduler");
  startBackupScheduler();
}
