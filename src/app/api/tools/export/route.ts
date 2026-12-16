import { api } from "@/lib/api";
import { prisma } from "@/lib/db";
import { buildWorkbook, fileResponse, stamp, XLSX_MIME } from "@/lib/excel";
import { toolWhere } from "@/lib/tool-query";
import { TOOL_STATUS, labelOf } from "@/lib/labels";

export const GET = api(["asset.view"], async ({ req }) => {
  const items = await prisma.tool.findMany({ where: toolWhere(req.nextUrl.searchParams), orderBy: [{ code: "asc" }], take: 20000 });
  const rows = items.map((t) => ({
    ...t, value: t.value == null ? null : Number(t.value), date: t.inServiceDate ? t.inServiceDate.toISOString().slice(0, 10).split("-").reverse().join("/") : t.inServiceText, statusText: labelOf(TOOL_STATUS, t.status),
  }));
  const buf = await buildWorkbook([{
    name: "Công cụ dụng cụ", title: "DANH SÁCH CÔNG CỤ DỤNG CỤ",
    columns: [
      { header: "Mã", key: "code", width: 10 }, { header: "Tên", key: "name", width: 42 }, { header: "Khu vực", key: "section", width: 26 },
      { header: "Mã nhóm sổ", key: "groupCode", width: 10 }, { header: "ĐVT", key: "unit", width: 7 }, { header: "Số lượng", key: "quantity", type: "number", width: 9 },
      { header: "Hư hỏng", key: "damagedQty", type: "number", width: 9 }, { header: "Thành tiền", key: "value", type: "money", width: 15 },
      { header: "Ngày đưa vào dùng", key: "date", width: 12 }, { header: "Vị trí", key: "location", width: 24 }, { header: "Bộ phận dùng", key: "usedBy", width: 18 },
      { header: "Tình trạng", key: "statusText", width: 13 }, { header: "Ghi trên sổ", key: "condition", width: 30 }, { header: "Ghi chú", key: "note", width: 30 }, { header: "Cần xem lại", key: "needsReview", width: 36 },
    ],
    rows,
    totals: { name: "TỔNG", quantity: rows.reduce((a, r) => a + r.quantity, 0), damagedQty: rows.reduce((a, r) => a + r.damagedQty, 0), value: rows.reduce((a, r) => a + (r.value ?? 0), 0) },
  }]);
  return fileResponse(buf, `cong-cu-dung-cu-${stamp()}.xlsx`, XLSX_MIME);
});
