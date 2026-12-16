import { z } from "zod";
import { api, parseBody } from "@/lib/api";
import { audit } from "@/lib/audit";
import { backupPath, restoreBackup } from "@/lib/backup";
import { badRequest } from "@/lib/errors";

const schema = z.object({ name: z.string().min(1, "Chọn bản sao lưu"), confirm: z.string() });

// Phục hồi toàn bộ dữ liệu từ 1 bản sao lưu (xoá dữ liệu hiện tại, đã tự sao lưu trước)
export const POST = api(["backup.manage"], async ({ req, user }) => {
  const { name, confirm } = await parseBody(req, schema);
  if (confirm.trim().toUpperCase() !== "PHUC HOI") throw badRequest("Gõ đúng chữ PHUC HOI để xác nhận");
  const r = await restoreBackup(await backupPath(name));
  // Sau khi phục hồi, bảng người dùng đã thay → ghi nhật ký không gắn người
  await audit(null, "BACKUP_RESTORE", "Backup", name, `Phục hồi dữ liệu từ ${name} (người thực hiện: ${user.fullName})`, null, { ...r, counts: undefined });
  return r;
});
