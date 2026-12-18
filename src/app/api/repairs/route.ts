import { api, pageParams, parseBody } from "@/lib/api";
import { prisma } from "@/lib/db";
import { repairCreateSchema } from "@/lib/validators";
import { nextMonthlyCode } from "@/lib/codes";
import { audit } from "@/lib/audit";
import { conflict, notFound } from "@/lib/errors";
import { markBrokenOnCreate } from "@/lib/repair";
import { notify, usersWithPerm } from "@/lib/alerts";
import { repairWhere } from "@/lib/repair-query";

export const GET = api(["repair.view"], async ({ req, user }) => {
  const { skip, take, page, pageSize } = pageParams(req);
  const where = repairWhere(req.nextUrl.searchParams, user.id);
  const [total, items] = await Promise.all([
    prisma.repairRequest.count({ where }),
    prisma.repairRequest.findMany({
      where,
      skip,
      take,
      orderBy: [{ detectedAt: "desc" }],
      include: {
        asset: { select: { id: true, code: true, name: true } },
        reporter: { select: { fullName: true } },
        technician: { select: { fullName: true } },
        record: { select: { downtimeMinutes: true, laborCost: true, materialCost: true, outsourceCost: true } },
      },
    }),
  ]);
  return { total, page, pageSize, items };
});

export const POST = api(["repair.create"], async ({ req, user }) => {
  const d = await parseBody(req, repairCreateSchema);
  const asset = await prisma.asset.findUnique({ where: { id: d.assetId } });
  if (!asset) throw notFound("Thiết bị");
  if (asset.status === "DISPOSED") throw conflict("Thiết bị đã thanh lý");
  const open = await prisma.repairRequest.findFirst({ where: { assetId: d.assetId, status: { notIn: ["COMPLETED", "CANCELLED"] } }, select: { id: true, code: true } });
  if (open) throw conflict(`Máy ${asset.code} đang có phiếu ${open.code} chưa xử lý xong. Mở phiếu đó để bổ sung thông tin thay vì tạo phiếu mới.`);
  const priority = d.priority ?? (d.severity === "CRITICAL" ? "URGENT" : d.severity === "HIGH" ? "HIGH" : "NORMAL");
  const r = await prisma.$transaction(async (tx) => {
    const created = await tx.repairRequest.create({
      data: {
        code: await nextMonthlyCode(tx, "SC"),
        assetId: d.assetId,
        detectedAt: d.detectedAt ?? new Date(),
        reporterId: user.id,
        departmentId: d.departmentId ?? user.departmentId,
        description: d.description,
        severity: d.severity,
        priority,
        machineStopped: d.machineStopped,
        status: "WAITING_ACCEPT",
      },
    });
    await tx.repairStatusHistory.createMany({
      data: [
        { repairRequestId: created.id, toStatus: "NEW", changedById: user.id, note: "Tạo phiếu" },
        { repairRequestId: created.id, fromStatus: "NEW", toStatus: "WAITING_ACCEPT", changedById: user.id, note: "Gửi yêu cầu sửa chữa" },
      ],
    });
    await markBrokenOnCreate(tx, d.assetId, created.id, d.machineStopped, d.description, user.id);
    await audit(user, "REPAIR_CREATE", "RepairRequest", created.id, `Báo hỏng ${asset.code}: ${d.description}`, null, d, tx);
    return created;
  });
  // Không báo lại cho chính người vừa báo hỏng
  await notify((await usersWithPerm("repair.accept", "repair.approve")).filter((id) => id !== user.id), {
    type: "REPAIR_NEW",
    title: `${d.severity === "CRITICAL" || d.severity === "HIGH" ? "⚠ " : ""}Báo hỏng ${asset.code}: ${r.code}`,
    message: d.description.slice(0, 200),
    link: `/sua-chua/${r.id}`,
    dedupeKey: `repair-new-${r.id}`,
  });
  return { id: r.id, code: r.code };
});
