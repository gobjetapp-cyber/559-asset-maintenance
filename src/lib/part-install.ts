import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma, type Tx } from "./db";
import { badRequest, conflict, notFound } from "./errors";
import { hoursAt, lifeInfo, planReplacement, type MeterPoint } from "./part-life";

type Db = Tx | typeof prisma;
const n = (v: unknown) => (v == null ? null : Number(v));

/** Giờ chạy của máy tại thời điểm t (lần ghi đồng hồ gần nhất trước đó) */
export async function meterHoursAt(db: Db, assetId: number, at: Date): Promise<number | null> {
  const r = await db.assetMeterReading.findFirst({
    where: { assetId, readingAt: { lte: at }, runningHours: { not: null } },
    orderBy: { readingAt: "desc" },
    select: { runningHours: true },
  });
  return n(r?.runningHours);
}

/**
 * Ghi 1 lần lắp linh kiện vào máy. Nếu replaceOld thì tháo những cái cũ nhất đang lắp
 * (cùng linh kiện, cùng máy), đủ đúng số lượng lắp mới, và ghi lại ngày tháo.
 */
export async function installPart(
  tx: Tx,
  p: {
    sparePartId: number;
    assetId: number;
    quantity: number;
    installedAt: Date;
    inventoryTransactionId?: number | null;
    repairRequestId?: number | null;
    maintenanceTaskId?: number | null;
    replaceOld: boolean;
    note?: string | null;
    userId: number;
  },
) {
  const hours = await meterHoursAt(tx, p.assetId, p.installedAt);
  let replaced = 0;
  if (p.replaceOld) {
    const open = await tx.partInstallation.findMany({
      where: { assetId: p.assetId, sparePartId: p.sparePartId, removedAt: null, installedAt: { lte: p.installedAt } },
      select: { id: true, quantity: true, installedAt: true },
    });
    const steps = planReplacement(open.map((o) => ({ ...o, quantity: Number(o.quantity) })), p.quantity);
    for (const s of steps) {
      const closeData = {
        removedAt: p.installedAt,
        removeHours: hours,
        removeReason: "Thay linh kiện mới",
        removedByTxnId: p.inventoryTransactionId ?? null,
      };
      if (s.whole) {
        await tx.partInstallation.update({ where: { id: s.id }, data: closeData });
      } else {
        // Thay một phần: giữ phần còn lại đang lắp, tách phần đã tháo thành dòng riêng
        const o = await tx.partInstallation.findUniqueOrThrow({ where: { id: s.id } });
        await tx.partInstallation.update({ where: { id: s.id }, data: { quantity: Number(o.quantity) - s.take } });
        const { id: _id, createdAt: _c, ...rest } = o;
        void _id;
        void _c;
        await tx.partInstallation.create({ data: { ...rest, quantity: s.take, ...closeData } });
      }
      replaced += s.take;
    }
  }
  const created = await tx.partInstallation.create({
    data: {
      sparePartId: p.sparePartId,
      assetId: p.assetId,
      quantity: p.quantity,
      installedAt: p.installedAt,
      installHours: hours,
      inventoryTransactionId: p.inventoryTransactionId ?? null,
      repairRequestId: p.repairRequestId ?? null,
      maintenanceTaskId: p.maintenanceTaskId ?? null,
      note: p.note ?? null,
      createdById: p.userId,
    },
  });
  return { installation: created, replaced };
}

/** Hoàn tác lần lắp gắn với phiếu xuất (khi trả lại kho): xóa lần lắp, mở lại những cái nó đã thay */
export async function undoInstall(tx: Tx, inventoryTransactionId: number) {
  await tx.partInstallation.deleteMany({ where: { inventoryTransactionId, removedAt: null } });
  await tx.partInstallation.updateMany({
    where: { removedByTxnId: inventoryTransactionId },
    data: { removedAt: null, removeHours: null, removeReason: null, removedByTxnId: null },
  });
}

/** Tháo linh kiện ra khỏi máy (hỏng, bỏ không thay, chuyển máy…) */
export async function removeInstallation(tx: Tx, id: number, p: { removedAt: Date; quantity?: number | null; reason: string }) {
  const o = await tx.partInstallation.findUnique({ where: { id } });
  if (!o) throw notFound("Lần lắp linh kiện");
  if (o.removedAt) throw conflict("Linh kiện này đã được ghi tháo ra rồi");
  if (p.removedAt.getTime() < o.installedAt.getTime()) throw badRequest("Ngày tháo không được trước ngày lắp");
  const qty = Number(o.quantity);
  const take = p.quantity ?? qty;
  if (!(take > 0) || take > qty) throw badRequest(`Số lượng tháo phải từ 1 đến ${qty}`);
  const closeData = { removedAt: p.removedAt, removeHours: await meterHoursAt(tx, o.assetId, p.removedAt), removeReason: p.reason };
  if (take >= qty) return tx.partInstallation.update({ where: { id }, data: closeData });
  await tx.partInstallation.update({ where: { id }, data: { quantity: qty - take } });
  const { id: _id, createdAt: _c, ...rest } = o;
  void _id;
  void _c;
  return tx.partInstallation.create({ data: { ...rest, quantity: take, ...closeData } });
}

const INCLUDE = {
  sparePart: { select: { id: true, code: true, name: true, unit: true, expectedLifeDays: true, expectedLifeHours: true } },
  asset: { select: { id: true, code: true, name: true } },
} satisfies Prisma.PartInstallationInclude;

/** Danh sách lần lắp kèm số ngày / giờ đã dùng và mức tuổi thọ */
export async function listInstallations(where: Prisma.PartInstallationWhereInput, opts: { take?: number; now?: Date } = {}) {
  const now = opts.now ?? new Date();
  const rows = await prisma.partInstallation.findMany({
    where,
    include: INCLUDE,
    orderBy: [{ removedAt: { sort: "desc", nulls: "first" } }, { installedAt: "desc" }],
    take: opts.take ?? 2000,
  });
  // Giờ chạy mới nhất của từng máy có linh kiện đang lắp
  const assetIds = [...new Set(rows.filter((r) => !r.removedAt).map((r) => r.assetId))];
  const latest = new Map<number, MeterPoint[]>();
  if (assetIds.length) {
    const readings = await prisma.$queryRaw<{ asset_id: number; at: Date; hours: string }[]>`
      SELECT DISTINCT ON (asset_id) asset_id, reading_at at, running_hours::text hours
      FROM asset_meter_readings WHERE running_hours IS NOT NULL AND asset_id = ANY(${assetIds}::int[])
      ORDER BY asset_id, reading_at DESC`;
    for (const r of readings) latest.set(r.asset_id, [{ at: r.at, hours: Number(r.hours) }]);
  }
  return rows.map((r) => {
    const endHours = r.removedAt ? n(r.removeHours) : hoursAt(latest.get(r.assetId) ?? [], now);
    const life = lifeInfo(
      {
        installedAt: r.installedAt,
        removedAt: r.removedAt,
        installHours: n(r.installHours),
        endHours,
        expectedLifeDays: r.sparePart.expectedLifeDays,
        expectedLifeHours: r.sparePart.expectedLifeHours,
      },
      now,
    );
    return {
      id: r.id,
      quantity: Number(r.quantity),
      installedAt: r.installedAt,
      removedAt: r.removedAt,
      removeReason: r.removeReason,
      note: r.note,
      manual: r.inventoryTransactionId == null,
      repairRequestId: r.repairRequestId,
      maintenanceTaskId: r.maintenanceTaskId,
      sparePart: r.sparePart,
      asset: r.asset,
      ...life,
    };
  });
}

export type InstallationRow = Awaited<ReturnType<typeof listInstallations>>[number];
