import { api, idParam } from "@/lib/api";
import { prisma } from "@/lib/db";
import { notFound } from "@/lib/errors";
import { addMonths, dayOnly } from "@/lib/schedule";

// Lịch sử riêng của từng máy: bảo trì, sửa chữa, vật tư đã thay, tình trạng, số giờ chạy, chi phí theo tháng
export const GET = api(["asset.view"], async ({ params }) => {
  const id = idParam(params);
  const exists = await prisma.asset.findUnique({ where: { id }, select: { id: true } });
  if (!exists) throw notFound("Tài sản");
  const today = dayOnly();
  const from = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 23, 1));

  const [maintenance, repairs, materials, statusHistory, meters, monthlyCost, monthlyDowntime] = await Promise.all([
    prisma.maintenanceTask.findMany({
      where: { assetId: id, status: { in: ["COMPLETED", "SKIPPED"] } },
      orderBy: { completedAt: "desc" },
      take: 300,
      select: {
        id: true, code: true, dueDate: true, status: true, completedAt: true, skipReason: true,
        plan: { select: { title: true, code: true } },
        record: { select: { result: true, summary: true, durationMinutes: true, laborCost: true, materialCost: true, outsourceCost: true, exceptionReason: true, performedBy: { select: { fullName: true } } } },
      },
    }),
    prisma.repairRequest.findMany({
      where: { assetId: id },
      orderBy: { detectedAt: "desc" },
      select: {
        id: true, code: true, status: true, severity: true, detectedAt: true, description: true,
        technician: { select: { fullName: true } },
        record: { select: { cause: true, causeCategory: true, solution: true, finishedAt: true, downtimeMinutes: true, laborCost: true, materialCost: true, outsourceCost: true } },
      },
    }),
    prisma.maintenanceMaterial.findMany({
      where: { assetId: id },
      orderBy: { createdAt: "desc" },
      select: {
        id: true, quantity: true, unitPrice: true, totalCost: true, createdAt: true,
        sparePart: { select: { code: true, name: true, unit: true } },
        repairRequest: { select: { id: true, code: true } },
        maintenanceTask: { select: { id: true, code: true } },
      },
    }),
    prisma.assetStatusHistory.findMany({
      where: { assetId: id },
      orderBy: { changedAt: "desc" },
      take: 200,
      include: { changedBy: { select: { fullName: true } } },
    }),
    prisma.assetMeterReading.findMany({ where: { assetId: id }, orderBy: { readingAt: "desc" }, take: 50, include: { recordedBy: { select: { fullName: true } } } }),
    prisma.$queryRaw<{ ym: string; source: string; total: string }[]>`
      SELECT to_char(cost_date,'YYYY-MM') ym, source::text, SUM(amount)::text total FROM maintenance_costs
      WHERE asset_id = ${id} AND cost_date >= ${from} GROUP BY 1,2`,
    prisma.$queryRaw<{ ym: string; minutes: number; count: number }[]>`
      SELECT to_char(r.detected_at AT TIME ZONE 'Asia/Ho_Chi_Minh','YYYY-MM') ym, COALESCE(SUM(rr.downtime_minutes),0)::int minutes, COUNT(*)::int count
      FROM repair_requests r LEFT JOIN repair_records rr ON rr.repair_request_id = r.id
      WHERE r.asset_id = ${id} AND r.status <> 'CANCELLED' AND r.detected_at >= ${from} GROUP BY 1`,
  ]);

  const months = Array.from({ length: 24 }, (_, i) => {
    const d = addMonths(from, i);
    const ym = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    const cost = monthlyCost.filter((r) => r.ym === ym);
    const dt = monthlyDowntime.find((r) => r.ym === ym);
    return {
      ym,
      label: `T${d.getUTCMonth() + 1}/${String(d.getUTCFullYear()).slice(2)}`,
      preventive: Number(cost.find((c) => c.source === "PREVENTIVE")?.total ?? 0),
      corrective: Number(cost.find((c) => c.source === "CORRECTIVE")?.total ?? 0),
      other: Number(cost.find((c) => c.source === "OTHER")?.total ?? 0),
      downtimeHours: Math.round(((dt?.minutes ?? 0) / 60) * 10) / 10,
      failures: dt?.count ?? 0,
    };
  });

  return { maintenance, repairs, materials, statusHistory, meters, months };
});
