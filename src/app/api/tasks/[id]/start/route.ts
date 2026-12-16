import { api, idParam } from "@/lib/api";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { startTask } from "@/lib/maintenance";

export const POST = api(["task.execute"], async ({ params, user }) => {
  const id = idParam(params);
  await prisma.$transaction(async (tx) => {
    const t = await startTask(tx, id, user);
    await audit(user, "TASK_START", "MaintenanceTask", id, `Bắt đầu bảo trì ${t.code}`, null, null, tx);
  });
  return { ok: true };
});
