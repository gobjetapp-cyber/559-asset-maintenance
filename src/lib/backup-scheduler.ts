import "server-only";
// Tự sao lưu mỗi đêm. Nếu máy tắt đúng giờ sao lưu thì lần bật máy sau sẽ sao lưu bù.
import { backupStatus, runBackup } from "./backup";
import { getSettings } from "./settings";

const CHECK_MS = 10 * 60_000;
const START_DELAY_MS = 2 * 60_000;
const H = 3600_000;

/** Đến lúc sao lưu chưa? (tính theo giờ của máy chạy phần mềm) */
export function backupDue(now: Date, last: Date | null, hour: number) {
  if (!last || Number.isNaN(last.getTime())) return true;
  const age = now.getTime() - last.getTime();
  if (age >= 26 * H) return true; // quá lâu chưa sao lưu (máy tắt qua đêm) → sao lưu bù ngay
  const slot = new Date(now);
  slot.setHours(hour, 0, 0, 0);
  return now >= slot && last < slot; // đã qua giờ sao lưu hôm nay mà chưa sao lưu sau mốc đó
}

let started = false;
export function startBackupScheduler() {
  if (started) return;
  started = true;
  const tick = async () => {
    try {
      const [st, s] = await Promise.all([backupStatus(), getSettings()]);
      if (st.running) return;
      if (!backupDue(new Date(), st.lastAt ? new Date(st.lastAt) : null, Number(s.backup_hour) || 0)) return;
      const r = await runBackup();
      console.log(`[sao lưu] xong ${r.file} (${r.rows} dòng, ${r.filesCopied} file mới)`);
    } catch (e) {
      console.error("[sao lưu] lỗi:", e instanceof Error ? e.message : e);
    }
  };
  setTimeout(() => {
    void tick();
    setInterval(() => void tick(), CHECK_MS).unref?.();
  }, START_DELAY_MS).unref?.();
}
