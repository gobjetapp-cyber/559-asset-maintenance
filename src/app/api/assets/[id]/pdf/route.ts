import { api, idParam } from "@/lib/api";
import { prisma } from "@/lib/db";
import { notFound } from "@/lib/errors";
import { fileResponse } from "@/lib/excel";
import { PDF_MIME, infoGrid, renderPdf, table } from "@/lib/pdf";
import { dDate, dTime, vnd } from "@/lib/report-export";
import { getSettings } from "@/lib/settings";
import { ASSET_STATUS, FAILURE_CAUSE, REPAIR_STATUS, labelOf } from "@/lib/labels";

// Lý lịch máy dạng PDF: thông tin, lịch sử bảo trì, sửa chữa, vật tư đã thay, đổi tình trạng, chi phí
export const GET = api(["asset.view"], async ({ params }) => {
  const id = idParam(params);
  const a = await prisma.asset.findUnique({
    where: { id },
    include: { category: true, location: true, department: true, supplier: { select: { name: true } }, responsibleUser: { select: { fullName: true } } },
  });
  if (!a) throw notFound("Tài sản");

  const [settings, tasks, repairs, materials, statuses, costs] = await Promise.all([
    getSettings(),
    prisma.maintenanceTask.findMany({
      where: { assetId: id, status: { in: ["COMPLETED", "SKIPPED"] } },
      orderBy: { dueDate: "desc" },
      take: 300,
      select: { code: true, dueDate: true, status: true, completedAt: true, skipReason: true, plan: { select: { title: true } }, record: { select: { summary: true, result: true, performedBy: { select: { fullName: true } } } } },
    }),
    prisma.repairRequest.findMany({
      where: { assetId: id, status: { not: "CANCELLED" } },
      orderBy: { detectedAt: "desc" },
      take: 300,
      select: { code: true, status: true, detectedAt: true, description: true, technician: { select: { fullName: true } }, record: { select: { causeCategory: true, cause: true, solution: true, finishedAt: true, downtimeMinutes: true } } },
    }),
    prisma.maintenanceMaterial.findMany({
      where: { assetId: id },
      orderBy: { createdAt: "desc" },
      take: 300,
      select: { createdAt: true, quantity: true, totalCost: true, sparePart: { select: { code: true, name: true, unit: true } }, repairRequest: { select: { code: true } }, maintenanceTask: { select: { code: true } } },
    }),
    prisma.assetStatusHistory.findMany({ where: { assetId: id }, orderBy: { changedAt: "desc" }, take: 100, include: { changedBy: { select: { fullName: true } } } }),
    prisma.maintenanceCost.groupBy({ by: ["source"], where: { assetId: id }, _sum: { amount: true } }),
  ]);

  const cost = (s: string) => Number(costs.find((c) => c.source === s)?._sum.amount ?? 0);
  const totalCost = costs.reduce((x, c) => x + Number(c._sum.amount ?? 0), 0);
  const downMin = repairs.reduce((x, r) => x + (r.record?.downtimeMinutes ?? 0), 0);
  const section = (title: string, n: number) => ({ text: `${title} (${n})`, style: "h2" });
  const none = { text: "Chưa có.", style: "muted" };

  const doc = {
    info: { title: `Lý lịch máy ${a.code}` },
    content: [
      { text: `LÝ LỊCH MÁY ${a.code}`, style: "title" },
      { text: `${a.name} · ${settings.company_name} · In lúc ${dTime(new Date())}`, style: "sub" },
      infoGrid([
        ["Nhóm", a.category.name], ["Loại thiết bị", a.equipmentType], ["Hãng", a.manufacturer], ["Model", a.model], ["Số máy", a.serialNumber],
        ["Năm sản xuất", a.manufactureYear], ["Ngày đưa vào dùng", dDate(a.commissionDate)], ["Nguyên giá", a.originalCost == null ? null : `${vnd(Number(a.originalCost))} đ`],
        ["Nhà cung cấp", a.supplier?.name], ["Vị trí", a.location?.name], ["Bộ phận", a.department?.name], ["Người phụ trách", a.responsibleUser?.fullName],
        ["Tình trạng", labelOf(ASSET_STATUS, a.status)], ["Công suất", a.power], ["Giờ chạy", Number(a.runningHours) ? `${Number(a.runningHours).toLocaleString("vi-VN")} giờ` : null], ["Chu kỳ bảo trì", a.maintenanceCycle],
      ]),
      ...(a.specifications ? [{ text: "Thông số kỹ thuật", style: "h2" }, { text: a.specifications }] : []),
      ...(a.note ? [{ text: "Ghi chú", style: "h2" }, { text: a.note }] : []),
      { text: "Tổng hợp", style: "h2" },
      infoGrid([
        ["Số lần bảo trì", tasks.filter((t) => t.status === "COMPLETED").length], ["Số lần hỏng", repairs.length],
        ["Tổng giờ dừng máy", `${Math.round((downMin / 60) * 10) / 10} giờ`], ["CP bảo trì định kỳ", `${vnd(cost("PREVENTIVE"))} đ`],
        ["CP sửa chữa", `${vnd(cost("CORRECTIVE"))} đ`], ["Tổng chi phí", `${vnd(totalCost)} đ`],
      ]),
      section("Lịch sử sửa chữa", repairs.length),
      repairs.length
        ? table(["Mã phiếu", "Phát hiện", "Hư hỏng", "Nguyên nhân", "Cách xử lý", "Người sửa", "Xong lúc", "Trạng thái"],
          repairs.map((r) => [r.code, dTime(r.detectedAt), r.description, [r.record?.causeCategory ? labelOf(FAILURE_CAUSE, r.record.causeCategory) : "", r.record?.cause ?? ""].filter(Boolean).join(": "), r.record?.solution, r.technician?.fullName, dTime(r.record?.finishedAt), labelOf(REPAIR_STATUS, r.status)]),
          [55, 55, "*", 70, "*", 55, 55, 50])
        : none,
      section("Lịch sử bảo trì định kỳ", tasks.length),
      tasks.length
        ? table(["Mã việc", "Hạn", "Nội dung", "Làm xong", "Người làm", "Kết quả"],
          tasks.map((t) => [t.code, dDate(t.dueDate), t.plan.title, t.status === "SKIPPED" ? "Bỏ qua" : dTime(t.completedAt), t.record?.performedBy?.fullName, t.status === "SKIPPED" ? t.skipReason : (t.record?.summary ?? (t.record?.result === "NEEDS_REPAIR" ? "Cần sửa" : "Máy tốt"))]),
          [60, 50, "*", 60, 65, "*"])
        : none,
      section("Vật tư đã thay", materials.length),
      materials.length
        ? table(["Ngày", "Vật tư", "Số lượng", "Thành tiền (đ)", "Theo phiếu"],
          materials.map((m) => [dTime(m.createdAt).slice(0, 10), `${m.sparePart.code} – ${m.sparePart.name}`, `${Number(m.quantity).toLocaleString("vi-VN")} ${m.sparePart.unit}`, vnd(Number(m.totalCost)), m.repairRequest?.code ?? m.maintenanceTask?.code]),
          [55, "*", 60, 70, 70], ["left", "left", "right", "right", "left"])
        : none,
      section("Thay đổi tình trạng", statuses.length),
      statuses.length
        ? table(["Thời điểm", "Từ", "Sang", "Lý do", "Người đổi"],
          statuses.map((s) => [dTime(s.changedAt), s.fromStatus ? labelOf(ASSET_STATUS, s.fromStatus) : "", labelOf(ASSET_STATUS, s.toStatus), s.reason, s.changedBy?.fullName]),
          [70, 70, 70, "*", 80])
        : none,
    ],
  };
  return fileResponse(await renderPdf(doc), `ly-lich-${a.code}.pdf`, PDF_MIME);
});
