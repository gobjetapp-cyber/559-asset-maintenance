/* eslint-disable @typescript-eslint/no-explicit-any */
import { api, parseBody } from "@/lib/api";
import { getCatalog } from "@/lib/catalog";
import { audit } from "@/lib/audit";

export const GET = api(["catalog.manage", "asset.view"], async ({ params }) => {
  const c = getCatalog(params.type);
  const items = await (c.delegate() as any).findMany({ orderBy: c.order });
  return { items };
});

export const POST = api(["catalog.manage"], async ({ req, params, user }) => {
  const c = getCatalog(params.type);
  const data = await parseBody(req, c.schema as any);
  const item = await (c.delegate() as any).create({ data });
  await audit(user, "CATALOG_CREATE", params.type, item.id, `Thêm ${c.label}: ${item.name}`, null, item);
  return { id: item.id };
});
