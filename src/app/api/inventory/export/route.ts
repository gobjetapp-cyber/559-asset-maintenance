import { api } from "@/lib/api";
import { prisma } from "@/lib/db";
import { buildWorkbook, fileResponse, stamp, XLSX_MIME } from "@/lib/excel";
import { txnInclude, txnWhere } from "@/lib/inventory-query";
import { labelOf, TXN_TYPE } from "@/lib/labels";

export const GET = api(["part.view"], async ({ req }) => {
  const items = await prisma.inventoryTransaction.findMany({ where: txnWhere(req.nextUrl.searchParams), orderBy: { createdAt: "desc" }, take: 20000, include: txnInclude });
  const buf = await buildWorkbook([{
    name: "Nhập xuất", title: "SỔ NHẬP – XUẤT – KIỂM KÊ VẬT TƯ",
    columns: [
      { header: "Mã phiếu", key: "code", width: 14 }, { header: "Thời gian", key: "at", width: 17, type: "datetime" }, { header: "Loại", key: "type", width: 10 },
      { header: "Mã VT", key: "pcode", width: 10 }, { header: "Tên vật tư", key: "pname", width: 30 }, { header: "SL (+/−)", key: "qty", width: 10, type: "number" },
      { header: "ĐVT", key: "unit", width: 8 }, { header: "Đơn giá", key: "price", width: 13, type: "money" }, { header: "Thành tiền", key: "amount", width: 15, type: "money" },
      { header: "Tồn sau", key: "after", width: 10, type: "number" }, { header: "Dùng cho", key: "for", width: 20 }, { header: "Nhà cung cấp", key: "sup", width: 20 },
      { header: "Người thực hiện", key: "by", width: 20 }, { header: "Ghi chú", key: "note", width: 34 },
    ],
    rows: items.map((t) => ({
      code: t.code, at: t.createdAt, type: labelOf(TXN_TYPE, t.type), pcode: t.sparePart.code, pname: t.sparePart.name, qty: Number(t.quantity), unit: t.sparePart.unit,
      price: Number(t.unitPrice), amount: Number(t.totalAmount), after: Number(t.balanceAfter),
      for: [t.asset?.code, t.repairRequest?.code, t.maintenanceTask?.code].filter(Boolean).join(" · "), sup: t.supplier?.name ?? "", by: t.performedBy?.fullName ?? "", note: t.note ?? "",
    })),
  }]);
  return fileResponse(buf, `nhap-xuat-kho-${stamp()}.xlsx`, XLSX_MIME);
});
