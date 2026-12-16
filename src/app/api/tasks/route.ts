import { api, pageParams } from "@/lib/api";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { addDays, dayOnly } from "@/lib/schedule";

export const GET = api(["task.view"], async ({ req, user }) => {
  const sp = req.nextUrl.searchParams;
  const { skip, take, page, pageSize } = pageParams(req);
  const today = dayOnly();
  const where: Prisma.MaintenanceTaskWhereInput = {};
  const status = sp.get("status");
  const due = sp.get("due");
  if (status === "open" || (!status && due)) where.status = { in: ["PENDING", "IN_PROGRESS"] };
  else if (status) where.status = status as never;
  if (due === "overdue") where.dueDate = { lt: today };
  else if (due === "soon") where.dueDate = { gte: today, lte: addDays(today, 7) };
  else if (due === "today") where.dueDate = { lte: today };
  if (sp.get("assetId")) where.assetId = Number(sp.get("assetId"));
  if (sp.get("mine") === "1") where.assigneeId = user.id;
  const q = sp.get("q")?.trim();
  if (q) where.OR = [{ code: { contains: q, mode: "insensitive" } }, { asset: { code: { contains: q, mode: "insensitive" } } }, { asset: { name: { contains: q, mode: "insensitive" } } }, { plan: { title: { contains: q, mode: "insensitive" } } }];
  const openFirst = !status || status === "open";
  const [total, items] = await Promise.all([
    prisma.maintenanceTask.count({ where }),
    prisma.maintenanceTask.findMany({
      where,
      skip,
      take,
      orderBy: openFirst ? [{ dueDate: "asc" }] : [{ completedAt: "desc" }, { dueDate: "desc" }],
      include: {
        asset: { select: { id: true, code: true, name: true, location: { select: { name: true } } } },
        plan: { select: { id: true, title: true, frequencyType: true, intervalValue: true, estimatedMinutes: true } },
        assignee: { select: { fullName: true } },
        record: { select: { result: true, _count: { select: { items: true } } } },
      },
    }),
  ]);
  return { total, page, pageSize, today, items };
});
