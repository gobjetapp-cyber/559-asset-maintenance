import { z } from "zod";
import { api, idParam, parseBody } from "@/lib/api";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { skipTask } from "@/lib/maintenance";

const schema = z.object({ reason: z.string().trim().min(3, "Ghi rõ lý do bỏ qua").max(1000) });

export const POST = api(["plan.approve", "task.exception"], async ({ req, params, user }) => {
  const id = idParam(params);
  const { reason } = await parseBody(req, schema);
  await prisma.$transaction(async (tx) => {
    await skipTask(tx, id, user, reason);
    await audit(user, "TASK_SKIP", "MaintenanceTask", id, `Bỏ qua lần bảo trì: ${reason}`, null, null, tx);
  });
  return { ok: true };
});
