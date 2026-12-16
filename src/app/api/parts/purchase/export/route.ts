import { api } from "@/lib/api";
import { buildWorkbook, fileResponse, stamp, XLSX_MIME } from "@/lib/excel";
import { purchaseList } from "@/lib/purchase";

export const GET = api(["part.view"], async () => {
  const { items, total } = await purchaseList();
  const buf = await buildWorkbook([{
    name: "Đề xuất mua", title: "DANH SÁCH VẬT TƯ – PHỤ TÙNG ĐỀ XUẤT MUA",
    subtitle: `Ngày lập: ${new Date().toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}`,
    columns: [
      { header: "Mã", key: "code", width: 12 }, { header: "Tên vật tư", key: "name", width: 34 }, { header: "ĐVT", key: "unit", width: 8 },
      { header: "Tồn kho", key: "onHand", width: 10, type: "number" }, { header: "Tối thiểu", key: "minQuantity", width: 10, type: "number" },
      { header: "Sắp phải thay", key: "dueQty", width: 12, type: "number" }, { header: "Đề xuất mua", key: "buy", width: 12, type: "number" },
      { header: "Đơn giá", key: "unitPrice", width: 14, type: "money" }, { header: "Thành tiền dự kiến", key: "amount", width: 18, type: "money" },
      { header: "Nhà cung cấp", key: "supplier", width: 22 }, { header: "Lý do", key: "reason", width: 40 },
    ],
    rows: items.map((x) => ({ ...x, supplier: x.supplier ?? "" })),
    totals: { name: "TỔNG CỘNG", amount: total },
  }]);
  return fileResponse(buf, `de-xuat-mua-vat-tu-${stamp()}.xlsx`, XLSX_MIME);
});
