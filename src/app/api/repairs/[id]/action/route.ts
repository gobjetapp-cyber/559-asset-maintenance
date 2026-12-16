import { z } from "zod";
import { api, idParam, parseBody } from "@/lib/api";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { repairAction } from "@/lib/repair";
import { notify, usersWithPerm } from "@/lib/alerts";
import { REPAIR_STATUS } from "@/lib/labels";

const schema = z.object({
  action: z.enum(["accept", "wait_parts", "resume", "finish", "approve", "reject", "cancel"]),
  note: z.string().trim().max(2000).optional().transform((v) => v || null),
  technicianId: z.number().int().positive().nullish(),
});

export const POST = api(["repair.view"], async ({ req, params, user }) => {
  const id = idParam(params);
  const d = await parseBody(req, schema);
  const res = await prisma.$transaction(async (tx) => {
    const out = await repairAction(tx, id, user, d.action, { note: d.note, technicianId: d.technicianId ?? null });
    await audit(user, "REPAIR_" + d.action.toUpperCase(), "RepairRequest", id,
      `Phiếu ${out.request.code}: ${REPAIR_STATUS[out.from].label} → ${REPAIR_STATUS[out.to].label}${d.note ? " – " + d.note : ""}`,
      { status: out.from }, { status: out.to, note: d.note }, tx);
    return out;
  });
  const r = res.request;
  const link = `/sua-chua/${id}`;
  const label = REPAIR_STATUS[res.to].label;
  // Thông báo cho đúng người
  if (d.action === "finish")
    await notify(await usersWithPerm("repair.approve"), { type: "REPAIR_ACCEPTANCE", title: `Chờ nghiệm thu: ${r.code}`, message: `Máy ${r.asset.code} đã sửa xong, cần nghiệm thu`, link, dedupeKey: `repair-finish-${id}-${Date.now()}` });
  const watchers = [r.reporterId, d.action === "accept" ? (d.technicianId ?? null) : r.technicianId].filter((x): x is number => !!x && x !== user.id);
  if (watchers.length && d.action !== "wait_parts")
    await notify([...new Set(watchers)], { type: "REPAIR_STATUS", title: `${r.code}: ${label}`, message: `Máy ${r.asset.code}${d.note ? " – " + d.note : ""}`, link, dedupeKey: `repair-${id}-${res.to}-${Date.now()}` });
  if (d.action === "wait_parts")
    await notify(await usersWithPerm("stock.in"), { type: "REPAIR_PARTS", title: `${r.code} đang chờ vật tư`, message: d.note ?? `Máy ${r.asset.code}`, link, dedupeKey: `repair-parts-${id}-${Date.now()}` });
  return { ok: true, status: res.to };
});
