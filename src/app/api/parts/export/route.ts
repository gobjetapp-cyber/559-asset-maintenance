import { api } from "@/lib/api";
import { prisma } from "@/lib/db";
import { buildWorkbook, fileResponse, stamp, XLSX_MIME } from "@/lib/excel";
import { partWhere } from "@/lib/part-query";

export const GET = api(["part.view"], async ({ req }) => {
  const items = await prisma.sparePart.findMany({ where: partWhere(req.nextUrl.searchParams), orderBy: { code: "asc" }, include: { supplier: { select: { name: true } } } });
  const rows = items.map((p) => {
    const q = Number(p.quantityOnHand), min = Number(p.minQuantity), price = Number(p.unitPrice);
    return { code: p.code, name: p.name, group: p.groupName ?? "", unit: p.unit, qty: q, min, price, value: q * price, sup: p.supplier?.name ?? "", loc: p.storageLocation ?? "", warn: q <= min ? "Dưới mức tối thiểu" : "" };
  });
  const buf = await buildWorkbook([{
    name: "Tồn kho", title: "BÁO CÁO TỒN KHO VẬT TƯ – PHỤ TÙNG", subtitle: `Ngày xuất: ${new Date().toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}`,
    columns: [
      { header: "Mã", key: "code", width: 12 }, { header: "Tên vật tư", key: "name", width: 34 }, { header: "Nhóm", key: "group", width: 16 },
      { header: "ĐVT", key: "unit", width: 8 }, { header: "Tồn", key: "qty", width: 10, type: "number" }, { header: "Tối thiểu", key: "min", width: 10, type: "number" },
      { header: "Đơn giá", key: "price", width: 14, type: "money" }, { header: "Giá trị tồn", key: "value", width: 16, type: "money" },
      { header: "Nhà cung cấp", key: "sup", width: 22 }, { header: "Vị trí kho", key: "loc", width: 16 }, { header: "Cảnh báo", key: "warn", width: 18 },
    ],
    rows,
    totals: { name: "TỔNG CỘNG", value: rows.reduce((s, r) => s + r.value, 0) },
  }]);
  return fileResponse(buf, `ton-kho-${stamp()}.xlsx`, XLSX_MIME);
});
