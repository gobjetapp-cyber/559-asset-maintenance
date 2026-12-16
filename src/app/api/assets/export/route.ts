import { api } from "@/lib/api";
import { prisma } from "@/lib/db";
import { assetOrder, assetWhere } from "@/lib/asset-query";
import { buildWorkbook, fileResponse, stamp, XLSX_MIME } from "@/lib/excel";
import { ASSET_STATUS } from "@/lib/labels";
import { audit } from "@/lib/audit";

export const GET = api(["asset.view"], async ({ req, user }) => {
  const sp = req.nextUrl.searchParams;
  const assets = await prisma.asset.findMany({
    where: assetWhere(sp),
    orderBy: assetOrder(sp),
    include: { category: true, location: true, department: true, supplier: true, responsibleUser: { select: { fullName: true } } },
  });
  const buf = await buildWorkbook([
    {
      name: "Tài sản",
      title: "DANH SÁCH TÀI SẢN – THIẾT BỊ XƯỞNG GIẶT 559",
      subtitle: `Xuất lúc ${new Date().toLocaleString("vi-VN")} – ${assets.length} tài sản`,
      columns: [
        { header: "STT", key: "stt", width: 6, type: "number" },
        { header: "Mã tài sản", key: "code", width: 14 },
        { header: "Tên tài sản", key: "name", width: 36 },
        { header: "Nhóm", key: "category", width: 24 },
        { header: "Loại thiết bị", key: "equipmentType", width: 22 },
        { header: "Hãng", key: "manufacturer", width: 18 },
        { header: "Model", key: "model", width: 14 },
        { header: "Số serial", key: "serialNumber", width: 16 },
        { header: "Năm SX", key: "manufactureYear", width: 9, type: "number" },
        { header: "Ngày đưa vào sử dụng", key: "commissionDate", width: 14, type: "date" },
        { header: "Ngày mua", key: "purchaseDate", width: 12, type: "date" },
        { header: "Nhà cung cấp", key: "supplier", width: 28 },
        { header: "Nguyên giá (đ)", key: "originalCost", width: 16, type: "money" },
        { header: "Khấu hao (tháng)", key: "depreciationMonths", width: 11, type: "number" },
        { header: "Vị trí", key: "location", width: 18 },
        { header: "Bộ phận sử dụng", key: "department", width: 20 },
        { header: "Người phụ trách", key: "responsible", width: 20 },
        { header: "Công suất", key: "power", width: 14 },
        { header: "Tình trạng", key: "status", width: 16 },
        { header: "Chu kỳ bảo trì", key: "maintenanceCycle", width: 24 },
        { header: "Số giờ chạy", key: "runningHours", width: 12, type: "number" },
        { header: "Thông số kỹ thuật", key: "specifications", width: 40 },
      ],
      rows: assets.map((a, i) => ({
        ...a,
        stt: i + 1,
        category: a.category.name,
        supplier: a.supplier?.name,
        location: a.location?.name,
        department: a.department?.name,
        responsible: a.responsibleUser?.fullName,
        status: ASSET_STATUS[a.status].label,
        originalCost: a.originalCost?.toString(),
        runningHours: a.runningHours.toString(),
      })),
      totals: { name: "TỔNG NGUYÊN GIÁ", originalCost: assets.reduce((s, a) => s + Number(a.originalCost ?? 0), 0) },
    },
  ]);
  await audit(user, "EXPORT", "Asset", null, `Xuất Excel danh sách tài sản (${assets.length} dòng)`);
  return fileResponse(buf, `Danh_sach_tai_san_${stamp()}.xlsx`, XLSX_MIME);
});
