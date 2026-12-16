import { api } from "@/lib/api";
import { prisma } from "@/lib/db";
import { buildWorkbook, fileResponse, stamp, XLSX_MIME } from "@/lib/excel";
import { repairWhere } from "@/lib/repair-query";
import { labelOf, REPAIR_STATUS, SEVERITY, FAILURE_CAUSE } from "@/lib/labels";
import { minutesToText } from "@/lib/format";

export const GET = api(["repair.view"], async ({ req, user }) => {
  const items = await prisma.repairRequest.findMany({
    where: repairWhere(req.nextUrl.searchParams, user.id),
    orderBy: { detectedAt: "desc" },
    take: 5000,
    include: { asset: { select: { code: true, name: true } }, reporter: { select: { fullName: true } }, technician: { select: { fullName: true } }, record: true },
  });
  const buf = await buildWorkbook([{ name: "Phiếu sửa chữa", title: "DANH SÁCH PHIẾU SỬA CHỮA", columns: [
    { header: "Mã phiếu", key: "code", width: 16 },
    { header: "Mã máy", key: "asset", width: 10 },
    { header: "Tên máy", key: "name", width: 28 },
    { header: "Phát hiện", key: "detected", width: 17, type: "datetime" },
    { header: "Mô tả", key: "desc", width: 40 },
    { header: "Mức độ", key: "sev", width: 12 },
    { header: "Trạng thái", key: "status", width: 16 },
    { header: "Người báo", key: "rep", width: 18 },
    { header: "Kỹ thuật", key: "tech", width: 18 },
    { header: "Nhóm nguyên nhân", key: "cc", width: 20 },
    { header: "Nguyên nhân", key: "cause", width: 30 },
    { header: "Cách xử lý", key: "sol", width: 30 },
    { header: "Dừng máy", key: "down", width: 14 },
    { header: "Vật tư (đ)", key: "mat", width: 14, type: "money" },
    { header: "Nhân công (đ)", key: "lab", width: 14, type: "money" },
    { header: "Thuê ngoài (đ)", key: "out", width: 14, type: "money" },
    { header: "Tổng (đ)", key: "total", width: 15, type: "money" },
  ], rows: items.map((r) => {
    const mat = Number(r.record?.materialCost ?? 0), lab = Number(r.record?.laborCost ?? 0), out = Number(r.record?.outsourceCost ?? 0);
    return {
      code: r.code, asset: r.asset.code, name: r.asset.name, detected: r.detectedAt, desc: r.description,
      sev: labelOf(SEVERITY, r.severity), status: labelOf(REPAIR_STATUS, r.status), rep: r.reporter?.fullName ?? "", tech: r.technician?.fullName ?? "",
      cc: r.record?.causeCategory ? labelOf(FAILURE_CAUSE, r.record.causeCategory) : "", cause: r.record?.cause ?? "", sol: r.record?.solution ?? "",
      down: r.record?.downtimeMinutes ? minutesToText(r.record.downtimeMinutes) : "", mat, lab, out, total: mat + lab + out,
    };
  }) }]);
  return fileResponse(buf, `phieu-sua-chua-${stamp()}.xlsx`, XLSX_MIME);
});
