import { api } from "@/lib/api";
import { prisma } from "@/lib/db";
import { buildWorkbook, fileResponse, stamp, XLSX_MIME } from "@/lib/excel";
import { costInclude, costWhere } from "@/lib/cost-query";
import { COST_CATEGORY, COST_SOURCE, labelOf } from "@/lib/labels";

export const GET = api(["cost.view"], async ({ req }) => {
  const items = await prisma.maintenanceCost.findMany({ where: costWhere(req.nextUrl.searchParams), orderBy: [{ costDate: "desc" }, { id: "desc" }], take: 50000, include: costInclude });
  const rows = items.map((c) => ({
    date: c.costDate, asset: c.asset?.code ?? "Chung", name: c.asset?.name ?? "", group: c.asset?.category.name ?? "", source: labelOf(COST_SOURCE, c.source),
    cat: labelOf(COST_CATEGORY, c.category), amount: Number(c.amount), desc: c.description ?? "", ref: c.repairRequest?.code ?? c.maintenanceTask?.code ?? "", auto: c.isAuto ? "Tự động" : "Nhập tay",
  }));
  const buf = await buildWorkbook([{
    name: "Chi phí", title: "CHI PHÍ BẢO TRÌ – SỬA CHỮA",
    columns: [
      { header: "Ngày", key: "date", width: 12, type: "date" }, { header: "Mã máy", key: "asset", width: 10 }, { header: "Tên máy", key: "name", width: 28 },
      { header: "Nhóm", key: "group", width: 22 }, { header: "Nguồn", key: "source", width: 18 }, { header: "Loại", key: "cat", width: 16 },
      { header: "Số tiền", key: "amount", width: 15, type: "money" }, { header: "Nội dung", key: "desc", width: 40 }, { header: "Phiếu", key: "ref", width: 15 }, { header: "Ghi", key: "auto", width: 10 },
    ],
    rows,
    totals: { desc: "TỔNG CỘNG", amount: rows.reduce((s, r) => s + r.amount, 0) },
  }]);
  return fileResponse(buf, `chi-phi-${stamp()}.xlsx`, XLSX_MIME);
});
