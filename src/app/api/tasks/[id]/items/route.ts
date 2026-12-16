import { z } from "zod";
import { api, idParam, parseBody } from "@/lib/api";
import { prisma } from "@/lib/db";
import { conflict, notFound } from "@/lib/errors";

const schema = z.object({
  items: z.array(z.object({ id: z.number().int(), result: z.enum(["PENDING", "PASS", "FAIL", "NA"]), note: z.string().trim().max(1000).nullish() })).max(200),
});

// Lưu kết quả từng mục checklist (lưu ngay khi bấm, không mất khi mất sóng giữa chừng)
export const PATCH = api(["task.execute"], async ({ req, params }) => {
  const id = idParam(params);
  const { items } = await parseBody(req, schema);
  const task = await prisma.maintenanceTask.findUnique({ where: { id }, include: { record: { select: { id: true } } } });
  if (!task || !task.record) throw notFound("Việc bảo trì");
  if (task.status !== "IN_PROGRESS") throw conflict("Việc chưa bắt đầu hoặc đã kết thúc");
  await prisma.$transaction(
    items.map((it) =>
      prisma.maintenanceRecordItem.updateMany({
        where: { id: it.id, recordId: task.record!.id },
        data: { result: it.result, note: it.note ?? null, checkedAt: it.result === "PENDING" ? null : new Date() },
      }),
    ),
  );
  return { ok: true };
});
