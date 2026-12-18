import { api, pageParams, parseBody } from "@/lib/api";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { planSchema } from "@/lib/validators";
import { nextSimpleCode } from "@/lib/codes";
import { audit } from "@/lib/audit";
import { can } from "@/lib/auth";
import { conflict, notFound } from "@/lib/errors";
import { ensureOpenTask, initialDue } from "@/lib/maintenance";
import { notify, usersWithPerm } from "@/lib/alerts";

export const GET = api(["plan.view"], async ({ req }) => {
  const sp = req.nextUrl.searchParams;
  const { skip, take, page, pageSize } = pageParams(req);
  const where: Prisma.MaintenancePlanWhereInput = {};
  const q = sp.get("q")?.trim();
  if (q) where.OR = [{ code: { contains: q, mode: "insensitive" } }, { title: { contains: q, mode: "insensitive" } }, { asset: { code: { contains: q, mode: "insensitive" } } }, { asset: { name: { contains: q, mode: "insensitive" } } }];
  if (sp.get("assetId")) where.assetId = Number(sp.get("assetId"));
  if (sp.get("status")) where.status = sp.get("status") as never;
  if (sp.get("frequencyType")) where.frequencyType = sp.get("frequencyType") as never;
  if (sp.get("categoryId")) where.asset = { categoryId: Number(sp.get("categoryId")) };
  const [total, items] = await Promise.all([
    prisma.maintenancePlan.count({ where }),
    prisma.maintenancePlan.findMany({
      where,
      skip,
      take,
      orderBy: [{ status: "asc" }, { nextDueDate: "asc" }, { code: "asc" }],
      include: {
        asset: { select: { id: true, code: true, name: true, status: true } },
        assignee: { select: { fullName: true } },
        _count: { select: { checklist: true } },
      },
    }),
  ]);
  return { total, page, pageSize, items };
});

export const POST = api(["plan.create"], async ({ req, user }) => {
  const d = await parseBody(req, planSchema);
  const asset = await prisma.asset.findUnique({ where: { id: d.assetId } });
  if (!asset) throw notFound("Thiết bị");
  if (asset.status === "DISPOSED") throw conflict("Thiết bị đã thanh lý");
  const approve = !!d.approveNow && can(user, "plan.approve");
  const plan = await prisma.$transaction(async (tx) => {
    const { checklist, approveNow: _a, ...rest } = d;
    void _a;
    let p = await tx.maintenancePlan.create({
      data: {
        ...rest,
        code: await nextSimpleCode(tx, "KH"),
        nextDueDate: rest.nextDueDate ?? rest.startDate,
        status: approve ? "APPROVED" : "DRAFT",
        approvedById: approve ? user.id : null,
        approvedAt: approve ? new Date() : null,
        createdById: user.id,
        checklist: { create: checklist.map((c, i) => ({ ...c, sortOrder: i + 1 })) },
      },
    });
    if (approve) {
      p = await tx.maintenancePlan.update({ where: { id: p.id }, data: await initialDue(tx, p) });
      await ensureOpenTask(tx, p);
    }
    await audit(user, "PLAN_CREATE", "MaintenancePlan", p.id, `Lập kế hoạch ${p.code} – ${p.title} cho ${asset.code}${approve ? " (duyệt luôn)" : ""}`, null, d, tx);
    return p;
  });
  if (!approve)
    await notify((await usersWithPerm("plan.approve")).filter((id) => id !== user.id), {
      type: "PLAN_APPROVAL", title: `Kế hoạch chờ duyệt: ${plan.code}`, message: `${asset.code} – ${plan.title}`, link: `/ke-hoach/${plan.id}`, dedupeKey: `plan-approve-${plan.id}`,
    });
  return { id: plan.id };
});
