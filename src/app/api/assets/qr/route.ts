import { api } from "@/lib/api";
import { prisma } from "@/lib/db";
import { assetOrder, assetWhere } from "@/lib/asset-query";
import { badRequest } from "@/lib/errors";
import { assetQrUrl, qrBaseUrl, qrSvg } from "@/lib/qr";
import { getSettings } from "@/lib/settings";

const MAX_LABELS = 300;

// Dữ liệu in tem QR: ?ids=1,2,3 hoặc dùng bộ lọc giống danh sách tài sản
export const GET = api(["asset.view"], async ({ req }) => {
  const sp = req.nextUrl.searchParams;
  const ids = sp.get("ids")?.split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0);
  const where = ids?.length ? { id: { in: ids } } : assetWhere(sp);
  const total = await prisma.asset.count({ where });
  if (total > MAX_LABELS) throw badRequest(`Mỗi lần in tối đa ${MAX_LABELS} tem. Hãy lọc bớt (đang chọn ${total} máy).`);
  const assets = await prisma.asset.findMany({
    where,
    orderBy: ids?.length ? [{ code: "asc" }] : assetOrder(sp),
    select: {
      id: true, code: true, name: true, model: true, serialNumber: true,
      category: { select: { name: true } }, location: { select: { name: true } }, department: { select: { name: true } },
    },
  });
  const [{ base, isLocalOnly }, settings] = await Promise.all([qrBaseUrl(req), getSettings()]);
  const items = await Promise.all(
    assets.map(async (a) => {
      const url = assetQrUrl(base, a.code);
      return { ...a, url, svg: await qrSvg(url) };
    }),
  );
  return { base, isLocalOnly, companyName: settings.company_name, items };
});
