import { z } from "zod";
import { api, idParam, parseBody } from "@/lib/api";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { badRequest, conflict, notFound } from "@/lib/errors";
import { setAssetStatus } from "@/lib/asset-status";
import { ASSET_STATUS } from "@/lib/labels";

const schema = z.object({
  status: z.enum(["ACTIVE", "MAINTENANCE", "BROKEN", "STOPPED", "DISPOSED"], { error: "Chọn tình trạng" }),
  reason: z.string().trim().max(1000).optional(),
});

export const POST = api(["asset.status"], async ({ req, params, user }) => {
  const id = idParam(params);
  const body = await parseBody(req, schema);
  const a = await prisma.asset.findUnique({ where: { id } });
  if (!a) throw notFound("Tài sản");
  if (a.status === "DISPOSED") throw conflict("Tài sản đã thanh lý, không đổi tình trạng được");
  if ((body.status === "DISPOSED" || body.status === "STOPPED") && !body.reason) throw badRequest("Ghi rõ lý do ngừng / thanh lý");
  if (body.status === "ACTIVE") {
    const open = await prisma.repairRequest.count({ where: { assetId: id, status: { notIn: ["COMPLETED", "CANCELLED"] }, machineStopped: true } });
    if (open) throw conflict("Máy đang có phiếu sửa chữa chưa nghiệm thu. Hãy hoàn tất phiếu sửa chữa trước.");
  }
  await prisma.$transaction(async (tx) => {
    await setAssetStatus(tx, id, body.status, body.reason || "Cập nhật thủ công", "MANUAL", null, user.id);
    if (body.status === "DISPOSED" || body.status === "STOPPED") {
      // Ngừng / thanh lý: dừng kế hoạch, hủy việc chưa làm (lịch sử cũ giữ nguyên)
      await tx.maintenancePlan.updateMany({
        where: { assetId: id, status: { in: ["APPROVED", "DRAFT"] } },
        data: { status: body.status === "DISPOSED" ? "CANCELLED" : "PAUSED" },
      });
      await tx.maintenanceTask.updateMany({
        where: { assetId: id, status: "PENDING" },
        data: { status: "CANCELLED", skipReason: `Máy chuyển sang “${ASSET_STATUS[body.status].label}”` },
      });
    }
    await audit(user, "ASSET_STATUS", "Asset", id, `${a.code}: ${ASSET_STATUS[a.status].label} → ${ASSET_STATUS[body.status].label}. ${body.reason ?? ""}`, { status: a.status }, { status: body.status }, tx);
  });
  return { ok: true };
});
