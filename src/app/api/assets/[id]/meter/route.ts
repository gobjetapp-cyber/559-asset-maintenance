import { z } from "zod";
import { api, idParam, parseBody } from "@/lib/api";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { badRequest, notFound } from "@/lib/errors";
import { optNumber, optText } from "@/lib/validators";

const schema = z.object({
  runningHours: optNumber("Số giờ chạy", { min: 0 }),
  cycles: optNumber("Số mẻ", { min: 0, int: true }),
  note: optText(500),
});

// Ghi số giờ chạy / số mẻ hiện tại (dùng cho bảo trì theo giờ chạy, chu kỳ)
export const POST = api(["asset.meter"], async ({ req, params, user }) => {
  const id = idParam(params);
  const body = await parseBody(req, schema);
  if (body.runningHours == null && body.cycles == null) throw badRequest("Nhập số giờ chạy hoặc số mẻ");
  const a = await prisma.asset.findUnique({ where: { id } });
  if (!a) throw notFound("Tài sản");
  if (body.runningHours != null && body.runningHours < Number(a.runningHours))
    throw badRequest(`Số giờ chạy mới phải ≥ số cũ (${Number(a.runningHours).toLocaleString("vi-VN")} giờ)`);
  if (body.cycles != null && body.cycles < a.operationCycles)
    throw badRequest(`Số mẻ mới phải ≥ số cũ (${a.operationCycles.toLocaleString("vi-VN")})`);
  await prisma.$transaction(async (tx) => {
    await tx.assetMeterReading.create({
      data: { assetId: id, runningHours: body.runningHours, cycles: body.cycles, note: body.note, recordedById: user.id },
    });
    await tx.asset.update({
      where: { id },
      data: {
        ...(body.runningHours != null ? { runningHours: body.runningHours } : {}),
        ...(body.cycles != null ? { operationCycles: body.cycles } : {}),
      },
    });
    await audit(user, "ASSET_METER", "Asset", id, `Ghi số máy ${a.code}: ${body.runningHours ?? "-"} giờ, ${body.cycles ?? "-"} mẻ`, null, body, tx);
  });
  return { ok: true };
});
