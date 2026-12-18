// Chạy 1 lần khi máy chủ khởi động:
//  • lịch tự sao lưu hằng đêm (tắt bằng BACKUP_AUTO=off, ví dụ khi đang phát triển)
//  • quét nhắc việc bảo trì mỗi 10 phút và gửi mail tổng hợp mỗi sáng (tắt bằng ALERTS_AUTO=off)
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.BACKUP_AUTO !== "off") {
    const { startBackupScheduler } = await import("./lib/backup-scheduler");
    startBackupScheduler();
  }
  if (process.env.ALERTS_AUTO !== "off") {
    const { startAlertScheduler } = await import("./lib/daily-digest");
    startAlertScheduler();
  }
}
