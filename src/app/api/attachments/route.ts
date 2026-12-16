import { api } from "@/lib/api";
import { prisma } from "@/lib/db";
import { assertCan } from "@/lib/auth";
import { badRequest, notFound } from "@/lib/errors";
import { ENTITY_TYPES, saveUpload, type EntityType } from "@/lib/storage";
import { audit } from "@/lib/audit";
import { attachmentPerms } from "@/lib/attachment-perms";

// Tải lên ảnh / video / tài liệu (multipart/form-data: entityType, entityId, files)
export const POST = api(null, async ({ req, user }) => {
  const form = await req.formData().catch(() => null);
  if (!form) throw badRequest("Không đọc được file gửi lên");
  const entityType = String(form.get("entityType") ?? "") as EntityType;
  const entityId = Number(form.get("entityId"));
  if (!ENTITY_TYPES.includes(entityType) || !Number.isInteger(entityId) || entityId <= 0) throw badRequest("Thiếu thông tin nơi đính kèm");
  assertCan(user, ...attachmentPerms(entityType));
  // Kiểm tra đối tượng tồn tại
  const exists =
    entityType.startsWith("ASSET")
      ? await prisma.asset.count({ where: { id: entityId } })
      : entityType.startsWith("REPAIR")
        ? await prisma.repairRequest.count({ where: { id: entityId } })
        : await prisma.maintenanceTask.count({ where: { id: entityId } });
  if (!exists) throw notFound();
  const files = form.getAll("files").filter((f): f is File => f instanceof File);
  if (!files.length) throw badRequest("Chưa chọn file");
  if (files.length > 10) throw badRequest("Tối đa 10 file mỗi lần");
  const saved = [];
  for (const f of files) saved.push(await saveUpload(f, entityType, entityId, user.id));
  await audit(user, "UPLOAD", entityType, entityId, `Tải lên ${saved.length} file: ${saved.map((s) => s.fileName).join(", ")}`);
  return { items: saved };
});
