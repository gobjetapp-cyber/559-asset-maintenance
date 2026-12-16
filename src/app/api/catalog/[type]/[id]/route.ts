/* eslint-disable @typescript-eslint/no-explicit-any */
import { api, idParam, parseBody } from "@/lib/api";
import { getCatalog } from "@/lib/catalog";
import { audit } from "@/lib/audit";
import { conflict, notFound } from "@/lib/errors";

export const PATCH = api(["catalog.manage"], async ({ req, params, user }) => {
  const c = getCatalog(params.type);
  const id = idParam(params);
  const d = c.delegate() as any;
  const old = await d.findUnique({ where: { id } });
  if (!old) throw notFound(c.label);
  const data = await parseBody(req, c.schema as any);
  const item = await d.update({ where: { id }, data });
  await audit(user, "CATALOG_UPDATE", params.type, id, `Sửa ${c.label}: ${item.name}`, old, item);
  return { id };
});

export const DELETE = api(["catalog.manage"], async ({ params, user }) => {
  const c = getCatalog(params.type);
  const id = idParam(params);
  const d = c.delegate() as any;
  const old = await d.findUnique({ where: { id } });
  if (!old) throw notFound(c.label);
  const used = await c.usage(id);
  if (used > 0) throw conflict(`${c.label} “${old.name}” đang được dùng ở ${used} nơi nên không xóa được. Hãy bỏ chọn “Đang dùng” để ẩn đi.`);
  await d.delete({ where: { id } });
  await audit(user, "CATALOG_DELETE", params.type, id, `Xóa ${c.label}: ${old.name}`, old, null);
  return { ok: true };
});
