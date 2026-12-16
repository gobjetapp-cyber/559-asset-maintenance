import "server-only";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { prisma } from "./db";
import { badRequest } from "./errors";

// Lưu file đính kèm vào thư mục uploads (đổi bằng biến UPLOAD_DIR). Trên Docker gắn thành volume.
export const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || path.join(process.cwd(), "uploads"));
export const MAX_FILE_MB = Number(process.env.MAX_UPLOAD_MB || 25);

const ALLOWED: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "image/heic": ".heic",
  "video/mp4": ".mp4",
  "video/quicktime": ".mov",
  "video/webm": ".webm",
  "application/pdf": ".pdf",
  "application/msword": ".doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
  "application/vnd.ms-excel": ".xls",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ".xlsx",
  "text/plain": ".txt",
};

export const ENTITY_TYPES = ["ASSET_IMAGE", "ASSET_DOC", "REPAIR_INCIDENT", "REPAIR_BEFORE", "REPAIR_AFTER", "MAINTENANCE"] as const;
export type EntityType = (typeof ENTITY_TYPES)[number];

/** Kiểm tra "chữ ký" đầu file để chặn file giả đuôi */
function sniff(buf: Buffer, mime: string) {
  const hex = buf.subarray(0, 12).toString("hex");
  if (mime === "image/jpeg") return hex.startsWith("ffd8ff");
  if (mime === "image/png") return hex.startsWith("89504e47");
  if (mime === "image/gif") return hex.startsWith("47494638");
  if (mime === "image/webp") return hex.startsWith("52494646") && buf.subarray(8, 12).toString() === "WEBP";
  if (mime === "application/pdf") return buf.subarray(0, 4).toString() === "%PDF";
  return true;
}

export async function saveUpload(file: File, entityType: EntityType, entityId: number, userId: number) {
  const mime = file.type || "application/octet-stream";
  const ext = ALLOWED[mime];
  if (!ext) throw badRequest(`Loại file “${file.name}” không được hỗ trợ (chỉ nhận ảnh, video, PDF, Word, Excel)`);
  if (file.size > MAX_FILE_MB * 1024 * 1024) throw badRequest(`File “${file.name}” vượt quá ${MAX_FILE_MB} MB`);
  if (file.size === 0) throw badRequest(`File “${file.name}” rỗng`);
  const buf = Buffer.from(await file.arrayBuffer());
  if (!sniff(buf, mime)) throw badRequest(`File “${file.name}” không đúng định dạng`);
  const sub = new Date().toISOString().slice(0, 7); // yyyy-mm
  const storedName = `${sub}/${randomBytes(16).toString("hex")}${ext}`;
  await mkdir(path.join(UPLOAD_DIR, sub), { recursive: true });
  await writeFile(path.join(UPLOAD_DIR, storedName), buf);
  return prisma.attachment.create({
    data: { entityType, entityId, fileName: file.name.slice(0, 250), storedName, mimeType: mime, size: file.size, uploadedById: userId },
  });
}

export async function readStored(storedName: string) {
  const full = path.resolve(UPLOAD_DIR, storedName);
  if (!full.startsWith(UPLOAD_DIR)) throw badRequest("Đường dẫn không hợp lệ");
  return readFile(full);
}

export async function deleteStored(storedName: string) {
  const full = path.resolve(UPLOAD_DIR, storedName);
  if (!full.startsWith(UPLOAD_DIR)) return;
  await unlink(full).catch(() => {});
}

export async function removeAttachmentsFor(types: string[], entityId: number) {
  const list = await prisma.attachment.findMany({ where: { entityType: { in: types }, entityId } });
  for (const a of list) await deleteStored(a.storedName);
  await prisma.attachment.deleteMany({ where: { id: { in: list.map((a) => a.id) } } });
}
