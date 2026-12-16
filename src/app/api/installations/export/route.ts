import { api } from "@/lib/api";
import { buildWorkbook, fileResponse, stamp, XLSX_MIME } from "@/lib/excel";
import { listInstallations } from "@/lib/part-install";
import { installWhere } from "@/lib/install-query";

const STATE: Record<string, string> = { OK: "Còn tốt", SOON: "Sắp đến hạn thay", OVER: "Quá tuổi thọ" };
const vnDate = (d: Date | null) => (d ? d.toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }) : "");

export const GET = api(["part.view"], async ({ req }) => {
  const items = await listInstallations(installWhere(req.nextUrl.searchParams));
  const buf = await buildWorkbook([{
    name: "Linh kiện trên máy", title: "THEO DÕI THỜI GIAN SỬ DỤNG LINH KIỆN TRÊN MÁY",
    subtitle: `Ngày xuất: ${new Date().toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}`,
    columns: [
      { header: "Máy", key: "asset", width: 26 }, { header: "Linh kiện", key: "part", width: 34 }, { header: "SL", key: "qty", width: 6, type: "number" },
      { header: "Ngày lắp", key: "installed", width: 12 }, { header: "Ngày tháo", key: "removed", width: 12 },
      { header: "Số ngày dùng", key: "days", width: 12, type: "number" }, { header: "Số giờ chạy", key: "hours", width: 12, type: "number" },
      { header: "% tuổi thọ", key: "pct", width: 10, type: "number" }, { header: "Tình trạng", key: "state", width: 18 }, { header: "Lý do tháo / ghi chú", key: "note", width: 30 },
    ],
    rows: items.map((i) => ({
      asset: `${i.asset.code} – ${i.asset.name}`, part: `${i.sparePart.code} – ${i.sparePart.name}`, qty: i.quantity,
      installed: vnDate(i.installedAt), removed: vnDate(i.removedAt), days: i.days, hours: i.hours ?? "", pct: i.pct ?? "",
      state: i.removedAt ? "Đã tháo" : i.state ? STATE[i.state] : "Đang lắp", note: i.removeReason ?? i.note ?? "",
    })),
  }]);
  return fileResponse(buf, `linh-kien-tren-may-${stamp()}.xlsx`, XLSX_MIME);
});
