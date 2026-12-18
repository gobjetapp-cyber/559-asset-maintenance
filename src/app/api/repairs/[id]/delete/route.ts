// Xóa hẳn phiếu sửa chữa – CHỈ tài khoản vai trò Admin (kiểm tra ở máy chủ, không chỉ ẩn nút).
// GET  → xem trước những gì sẽ bị xóa / trả lại kho
// POST { confirm: "<mã phiếu>" } → tự sao lưu, rồi xóa và ghi nhật ký hệ thống
import { z } from "zod";
import { api, idParam, parseBody } from "@/lib/api";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { AppError, badRequest } from "@/lib/errors";
import { runBackup } from "@/lib/backup";
import type { CurrentUser } from "@/lib/auth";
import { DELETE_TX_OPTIONS, deleteRepairFiles, deleteRepairRequest, previewRepairDeletion } from "@/lib/repair-delete";

function assertAdmin(user: CurrentUser) {
  if (user.roleCode !== "ADMIN") throw new AppError(403, "Chỉ tài khoản quản trị (Admin) được xóa phiếu sửa chữa");
}

export const GET = api(null, async ({ params, user }) => {
  assertAdmin(user);
  const p = await previewRepairDeletion(prisma, { id: idParam(params) });
  return { ...p, attachments: p.attachments.map((a) => ({ fileName: a.fileName })) };
});

const schema = z.object({ confirm: z.string().trim().max(50) });

export const POST = api(null, async ({ req, params, user }) => {
  assertAdmin(user);
  const id = idParam(params);
  const d = await parseBody(req, schema);
  const p = await previewRepairDeletion(prisma, { id });
  if (d.confirm.toUpperCase() !== p.code.toUpperCase()) throw badRequest(`Gõ đúng mã phiếu ${p.code} để xác nhận xóa`);

  // Sao lưu trước khi xóa; sao lưu lỗi thì không xóa
  let backupFile: string;
  try {
    backupFile = (await runBackup()).file;
  } catch (e) {
    throw new AppError(500, `Sao lưu trước khi xóa không thành công nên chưa xóa gì: ${e instanceof Error ? e.message : e}`);
  }
  await audit(user, "BACKUP_RUN", "Backup", backupFile, `Sao lưu tự động trước khi xóa phiếu ${p.code}`);

  const r = await prisma.$transaction((tx) => deleteRepairRequest(tx, id, user, `trên phần mềm, đã sao lưu trước ở ${backupFile}`), DELETE_TX_OPTIONS);
  await deleteRepairFiles(r.storedFiles);
  return { ok: true, code: r.code, backupFile, deleted: r.deleted, returnedMaterials: r.returnedMaterials };
});
