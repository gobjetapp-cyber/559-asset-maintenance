import { api, idParam } from "@/lib/api";
import { prisma } from "@/lib/db";
import { assertCan } from "@/lib/auth";
import { notFound } from "@/lib/errors";
import { deleteStored, readStored } from "@/lib/storage";
import { audit } from "@/lib/audit";
import { attachmentPerms, attachmentViewPerms } from "@/lib/attachment-perms";

export const GET = api(null, async ({ params, req, user }) => {
  const a = await prisma.attachment.findUnique({ where: { id: idParam(params) } });
  if (!a) throw notFound("File");
  assertCan(user, ...attachmentViewPerms(a.entityType));
  let buf: Buffer;
  try {
    buf = await readStored(a.storedName);
  } catch {
    throw notFound("File trên máy chủ");
  }
  const download = req.nextUrl.searchParams.get("download") === "1";
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": a.mimeType,
      "Content-Length": String(buf.length),
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(a.fileName)}`,
      "Cache-Control": "private, max-age=86400",
      "X-Content-Type-Options": "nosniff",
    },
  });
});

export const DELETE = api(null, async ({ params, user }) => {
  const a = await prisma.attachment.findUnique({ where: { id: idParam(params) } });
  if (!a) throw notFound("File");
  assertCan(user, ...attachmentPerms(a.entityType));
  await prisma.attachment.delete({ where: { id: a.id } });
  await deleteStored(a.storedName);
  await audit(user, "DELETE_FILE", a.entityType, a.entityId, `Xóa file ${a.fileName}`);
  return { ok: true };
});
