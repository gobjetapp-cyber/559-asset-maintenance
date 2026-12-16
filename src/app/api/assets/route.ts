import { api, pageParams, parseBody } from "@/lib/api";
import { prisma } from "@/lib/db";
import { assetSchema } from "@/lib/validators";
import { assetOrder, assetWhere } from "@/lib/asset-query";
import { audit } from "@/lib/audit";
import { conflict } from "@/lib/errors";

export const GET = api(["asset.view"], async ({ req }) => {
  const sp = req.nextUrl.searchParams;
  const { skip, take, page, pageSize } = pageParams(req);
  const where = assetWhere(sp);
  const [total, items] = await Promise.all([
    prisma.asset.count({ where }),
    prisma.asset.findMany({
      where,
      orderBy: assetOrder(sp),
      skip,
      take,
      select: {
        id: true, code: true, name: true, status: true, model: true, manufacturer: true, commissionDate: true, originalCost: true,
        category: { select: { id: true, name: true } },
        location: { select: { id: true, name: true } },
        department: { select: { id: true, name: true } },
        responsibleUser: { select: { id: true, fullName: true } },
        plans: { where: { status: "APPROVED" }, select: { nextDueDate: true }, orderBy: { nextDueDate: "asc" }, take: 1 },
        _count: { select: { repairs: { where: { status: { notIn: ["COMPLETED", "CANCELLED"] } } } } },
      },
    }),
  ]);
  return { total, page, pageSize, items };
});

export const POST = api(["asset.create"], async ({ req, user }) => {
  const data = await parseBody(req, assetSchema);
  if (await prisma.asset.findUnique({ where: { code: data.code } })) throw conflict(`Mã tài sản ${data.code} đã tồn tại`);
  const asset = await prisma.$transaction(async (tx) => {
    const a = await tx.asset.create({
      data: { ...data, runningHours: data.runningHours ?? 0, operationCycles: data.operationCycles ?? 0, createdById: user.id },
    });
    await tx.assetStatusHistory.create({ data: { assetId: a.id, toStatus: "ACTIVE", reason: "Khai báo tài sản", refType: "MANUAL", changedById: user.id } });
    await audit(user, "ASSET_CREATE", "Asset", a.id, `Thêm tài sản ${a.code} – ${a.name}`, null, a, tx);
    return a;
  });
  return { id: asset.id };
});
