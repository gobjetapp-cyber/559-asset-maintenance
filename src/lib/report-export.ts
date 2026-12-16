import "server-only";
import type { Report } from "./reports";
import type { SheetSpec } from "./excel";
import type { DocDef } from "./pdf";
import { table } from "./pdf";
import { ASSET_STATUS, COST_CATEGORY, COST_SOURCE, FAILURE_CAUSE, REPAIR_STATUS, SEVERITY, TASK_STATUS, labelOf } from "./labels";

// Chuyển báo cáo thành file Excel nhiều trang và file PDF tóm tắt

const pad = (n: number) => String(n).padStart(2, "0");
/** Ngày lưu dạng DATE (UTC 00:00) → dd/mm/yyyy */
export const dDate = (v: Date | string | null | undefined) => {
  if (!v) return "";
  const d = new Date(v);
  return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
};
/** Thời điểm → dd/mm/yyyy hh:mm giờ Việt Nam */
export const dTime = (v: Date | string | null | undefined) => {
  if (!v) return "";
  const d = new Date(new Date(v).getTime() + 7 * 3600_000);
  return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
};
export const vnd = (v: number | null | undefined) => (v == null ? "" : Math.round(v).toLocaleString("vi-VN"));
const numVi = (v: number | null | undefined, digits = 1) => (v == null ? "" : v.toLocaleString("vi-VN", { maximumFractionDigits: digits }));
const pct = (v: number | null | undefined) => (v == null ? "Chưa có" : `${(v * 100).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`);
const hours = (v: number | null | undefined) => (v == null ? "Chưa có" : `${numVi(v)} giờ`);
const causeLabel = (k: string | null) => (k && k !== "UNKNOWN" ? labelOf(FAILURE_CAUSE, k) : "Chưa ghi nguyên nhân");
const PM_RESULT: Record<string, string> = { onTime: "Đúng hạn", late: "Trễ hạn", skipped: "Bỏ qua", open: "Chưa làm" };

export type ReportScope = { company: string; categoryName: string | null; departmentName: string | null };

export function scopeText(r: Report, s: ReportScope) {
  const parts = [`Từ ${dDate(r.filter.from)} đến ${dDate(r.filter.to)}`];
  if (s.categoryName) parts.push(`Nhóm: ${s.categoryName}`);
  if (s.departmentName) parts.push(`Bộ phận: ${s.departmentName}`);
  return parts.join(" · ");
}

export function kpiRows(r: Report) {
  const k = r.kpi;
  return [
    { name: "MTBF – thời gian chạy trung bình giữa 2 lần hỏng", value: hours(k.mtbf), note: "Càng cao càng tốt" },
    { name: "MTTR – thời gian sửa trung bình mỗi lần", value: hours(k.mttr), note: "Càng thấp càng tốt" },
    { name: "Tỷ lệ sẵn sàng của máy", value: pct(k.availability), note: "Phần trăm thời gian máy chạy được" },
    { name: "Tỷ lệ bảo trì đúng hạn", value: pct(k.pmCompliance), note: `${r.maintenance.onTime}/${r.maintenance.due} việc đến hạn được làm đúng hạn` },
    { name: "Chi phí bảo trì bình quân mỗi máy", value: k.costPerAsset == null ? "Chưa có" : `${vnd(k.costPerAsset)} đ`, note: "" },
    { name: "Số lần hỏng", value: String(k.failures), note: "" },
    { name: "Tổng giờ dừng máy", value: hours(k.downtimeHours), note: `Tính theo ${r.basis.hoursPerDay} giờ làm việc mỗi ngày` },
    { name: "Số lần sửa xong", value: String(k.repairsDone), note: "" },
    { name: "Tổng chi phí", value: `${vnd(k.totalCost)} đ`, note: "" },
    { name: "Số máy trong báo cáo", value: String(r.basis.assets), note: `${r.basis.days} ngày` },
  ];
}

export function reportSheets(r: Report, s: ReportScope): SheetSpec[] {
  const sub = scopeText(r, s);
  return [
    {
      name: "Tổng quan KPI", title: `BÁO CÁO BẢO TRÌ – ${s.company.toUpperCase()}`, subtitle: sub,
      columns: [{ header: "Chỉ số", key: "name", width: 48 }, { header: "Kết quả", key: "value", width: 20 }, { header: "Ghi chú", key: "note", width: 50 }],
      rows: kpiRows(r),
    },
    {
      name: "Theo nhóm máy", title: "TÀI SẢN THEO NHÓM VÀ TÌNH TRẠNG", subtitle: sub,
      columns: [
        { header: "Nhóm", key: "name", width: 30 }, { header: "Tổng", key: "total", type: "number", width: 8 },
        { header: "Đang chạy", key: "ACTIVE", type: "number", width: 10 }, { header: "Đang bảo trì", key: "MAINTENANCE", type: "number", width: 11 },
        { header: "Đang hỏng", key: "BROKEN", type: "number", width: 10 }, { header: "Ngừng dùng", key: "STOPPED", type: "number", width: 10 },
        { header: "Thanh lý", key: "DISPOSED", type: "number", width: 9 }, { header: "Lần hỏng", key: "failures", type: "number", width: 9 },
        { header: "Giờ dừng máy", key: "downtimeHours", type: "number", width: 11 }, { header: "Bảo trì đúng hạn", key: "pm", width: 13 },
        { header: "Chi phí", key: "cost", type: "money", width: 15 },
      ],
      rows: r.groupSummary.map((g) => ({ ...g, pm: pct(g.pmCompliance) })),
      totals: { name: "TỔNG", total: r.basis.assets, ...r.statusTotals, failures: r.kpi.failures, downtimeHours: r.kpi.downtimeHours, pm: pct(r.kpi.pmCompliance), cost: r.assets.reduce((a, x) => a + x.cost, 0) },
    },
    {
      name: "Hiệu suất từng máy", title: "HIỆU SUẤT TỪNG MÁY", subtitle: sub,
      columns: [
        { header: "Mã", key: "code", width: 10 }, { header: "Tên máy", key: "name", width: 32 }, { header: "Nhóm", key: "group", width: 22 },
        { header: "Bộ phận", key: "department", width: 16 }, { header: "Tình trạng", key: "statusText", width: 13 },
        { header: "Lần hỏng", key: "failures", type: "number", width: 9 }, { header: "Giờ dừng", key: "downtimeHours", type: "number", width: 9 },
        { header: "MTBF (giờ)", key: "mtbf", type: "number", width: 10 }, { header: "MTTR (giờ)", key: "mttr", type: "number", width: 10 },
        { header: "Sẵn sàng", key: "avail", width: 9 }, { header: "CP định kỳ", key: "preventive", type: "money", width: 13 },
        { header: "CP sửa chữa", key: "corrective", type: "money", width: 13 }, { header: "Tổng chi phí", key: "cost", type: "money", width: 14 },
      ],
      rows: [...r.assets].sort((a, b) => b.failures - a.failures || b.cost - a.cost).map((a) => ({ ...a, statusText: labelOf(ASSET_STATUS, a.status), avail: pct(a.availability) })),
    },
    {
      name: "Bảo trì định kỳ", title: "VIỆC BẢO TRÌ ĐẾN HẠN TRONG KỲ", subtitle: `${sub} · Đúng hạn ${r.maintenance.onTime}, trễ ${r.maintenance.late}, bỏ qua ${r.maintenance.skipped}, chưa làm ${r.maintenance.open}`,
      columns: [
        { header: "Mã việc", key: "code", width: 14 }, { header: "Hạn", key: "dueDate", type: "date", width: 11 }, { header: "Máy", key: "asset", width: 10 },
        { header: "Tên máy", key: "assetName", width: 26 }, { header: "Nội dung", key: "title", width: 34 }, { header: "Người làm", key: "assignee", width: 18 },
        { header: "Hoàn thành lúc", key: "completedAt", type: "datetime", width: 16 }, { header: "Kết quả", key: "resultText", width: 11 },
      ],
      rows: r.maintenance.tasks.map((t) => ({ ...t, resultText: PM_RESULT[t.result] })),
    },
    {
      name: "Việc quá hạn", title: "VIỆC BẢO TRÌ ĐANG QUÁ HẠN", subtitle: "Tính đến hôm nay",
      columns: [
        { header: "Mã việc", key: "code", width: 14 }, { header: "Hạn", key: "dueDate", type: "date", width: 11 }, { header: "Trễ (ngày)", key: "daysLate", type: "number", width: 10 },
        { header: "Máy", key: "asset", width: 10 }, { header: "Tên máy", key: "assetName", width: 26 }, { header: "Nội dung", key: "title", width: 34 },
        { header: "Người làm", key: "assignee", width: 18 }, { header: "Trạng thái", key: "statusText", width: 14 },
      ],
      rows: r.overdue.map((t) => ({ ...t, statusText: labelOf(TASK_STATUS, t.status) })),
    },
    {
      name: "Sửa chữa", title: "SỬA CHỮA ĐỘT XUẤT", subtitle: sub,
      columns: [
        { header: "Mã phiếu", key: "code", width: 14 }, { header: "Phát hiện lúc", key: "detectedAt", type: "datetime", width: 16 }, { header: "Máy", key: "asset", width: 10 },
        { header: "Tên máy", key: "assetName", width: 26 }, { header: "Mức độ", key: "sev", width: 12 }, { header: "Trạng thái", key: "st", width: 15 },
        { header: "Nguyên nhân", key: "causeText2", width: 22 }, { header: "Người sửa", key: "technician", width: 18 }, { header: "Xong lúc", key: "finishedAt", type: "datetime", width: 16 },
        { header: "Giờ dừng máy", key: "downtimeHours", type: "number", width: 11 }, { header: "Giờ sửa", key: "repairHours", type: "number", width: 9 }, { header: "Chi phí", key: "cost", type: "money", width: 14 },
      ],
      rows: r.repairs.map((x) => ({ ...x, sev: labelOf(SEVERITY, x.severity), st: labelOf(REPAIR_STATUS, x.status), causeText2: x.cause ? labelOf(FAILURE_CAUSE, x.cause) : "" })),
    },
    {
      name: "Nguyên nhân hỏng", title: "PHÂN TÍCH NGUYÊN NHÂN HỎNG", subtitle: sub,
      columns: [{ header: "Nguyên nhân", key: "label", width: 32 }, { header: "Số lần", key: "count", type: "number", width: 10 }, { header: "Giờ dừng máy", key: "downtimeHours", type: "number", width: 13 }, { header: "Chi phí", key: "cost", type: "money", width: 15 }],
      rows: r.causes.map((c) => ({ ...c, label: causeLabel(c.key) })),
    },
    {
      name: "Chi phí theo tháng", title: "CHI PHÍ THEO THÁNG", subtitle: sub,
      columns: [
        { header: "Tháng", key: "label", width: 10 }, { header: "Bảo trì định kỳ", key: "PREVENTIVE", type: "money", width: 16 },
        { header: "Sửa chữa đột xuất", key: "CORRECTIVE", type: "money", width: 16 }, { header: "Khác", key: "OTHER", type: "money", width: 14 }, { header: "Tổng", key: "total", type: "money", width: 16 },
      ],
      rows: r.costs.months,
      totals: { label: "TỔNG", ...r.costs.bySource, total: r.costs.total },
    },
    {
      name: "Chi phí theo loại", title: "CHI PHÍ THEO LOẠI VÀ THEO NHÓM MÁY", subtitle: sub,
      columns: [{ header: "Phân loại", key: "label", width: 36 }, { header: "Số tiền", key: "value", type: "money", width: 16 }],
      rows: [
        ...r.costs.byType.map((x) => ({ label: `Loại: ${labelOf(COST_CATEGORY, x.key)}`, value: x.value })),
        ...Object.entries(r.costs.bySource).map(([k, v]) => ({ label: `Nguồn: ${labelOf(COST_SOURCE, k)}`, value: v })),
        ...r.costs.byGroup.map((x) => ({ label: `Nhóm: ${x.name}`, value: x.value })),
      ],
    },
    {
      name: "Vật tư đã dùng", title: "VẬT TƯ ĐÃ DÙNG", subtitle: sub,
      columns: [
        { header: "Mã", key: "code", width: 12 }, { header: "Tên vật tư", key: "name", width: 32 }, { header: "ĐVT", key: "unit", width: 7 }, { header: "Nhóm", key: "group", width: 16 },
        { header: "Số lượng", key: "qty", type: "number", width: 10 }, { header: "Số lần dùng", key: "uses", type: "number", width: 10 },
        { header: "Cho sửa chữa", key: "forRepair", type: "money", width: 14 }, { header: "Cho bảo trì", key: "forPm", type: "money", width: 14 }, { header: "Thành tiền", key: "value", type: "money", width: 15 },
      ],
      rows: r.materials,
      totals: { name: "TỔNG", value: r.materials.reduce((a, m) => a + m.value, 0) },
    },
  ];
}

export function reportPdf(r: Report, s: ReportScope): DocDef {
  const worst = [...r.assets].filter((a) => a.failures > 0).sort((a, b) => b.failures - a.failures || b.downtimeHours - a.downtimeHours).slice(0, 10);
  return {
    pageOrientation: "landscape",
    info: { title: "Báo cáo bảo trì" },
    content: [
      { text: `BÁO CÁO BẢO TRÌ – ${s.company.toUpperCase()}`, style: "title" },
      { text: `${scopeText(r, s)} · Lập lúc ${dTime(new Date())}`, style: "sub" },
      { text: "Chỉ số chính", style: "h2" },
      table(["Chỉ số", "Kết quả", "Ghi chú"], kpiRows(r).map((k) => [k.name, k.value, k.note]), ["*", 90, "*"]),
      { text: "Tài sản theo nhóm", style: "h2" },
      table(
        ["Nhóm", "Tổng", "Đang chạy", "Bảo trì", "Hỏng", "Ngừng", "Lần hỏng", "Giờ dừng", "Đúng hạn", "Chi phí (đ)"],
        r.groupSummary.map((g) => [g.name, g.total, g.ACTIVE, g.MAINTENANCE, g.BROKEN, g.STOPPED, g.failures, numVi(g.downtimeHours), pct(g.pmCompliance), vnd(g.cost)]),
        ["*", 34, 48, 40, 34, 38, 44, 44, 50, 80],
        ["left", "right", "right", "right", "right", "right", "right", "right", "right", "right"],
      ),
      ...(r.brokenAssets.length ? [
        { text: `Máy đang hỏng hoặc ngừng dùng (${r.brokenAssets.length})`, style: "h2" },
        table(["Mã", "Tên máy", "Nhóm", "Tình trạng", "Vị trí"], r.brokenAssets.map((a) => [a.code, a.name, a.group, labelOf(ASSET_STATUS, a.status), a.location]), [60, "*", 140, 80, 120]),
      ] : []),
      ...(worst.length ? [
        { text: "Máy hỏng nhiều nhất", style: "h2" },
        table(["Mã", "Tên máy", "Lần hỏng", "Giờ dừng", "MTTR (giờ)", "Sẵn sàng", "Chi phí (đ)"],
          worst.map((a) => [a.code, a.name, a.failures, numVi(a.downtimeHours), numVi(a.mttr), pct(a.availability), vnd(a.cost)]),
          [60, "*", 50, 55, 60, 55, 80], ["left", "left", "right", "right", "right", "right", "right"]),
      ] : []),
      ...(r.causes.length ? [
        { text: "Nguyên nhân hỏng", style: "h2" },
        table(["Nguyên nhân", "Số lần", "Giờ dừng", "Chi phí (đ)"], r.causes.map((c) => [causeLabel(c.key), c.count, numVi(c.downtimeHours), vnd(c.cost)]), ["*", 60, 70, 100], ["left", "right", "right", "right"]),
      ] : []),
      { text: "Chi phí theo tháng", style: "h2" },
      table(["Tháng", "Bảo trì định kỳ", "Sửa chữa đột xuất", "Khác", "Tổng"],
        [...r.costs.months.map((m) => [m.label, vnd(m.PREVENTIVE), vnd(m.CORRECTIVE), vnd(m.OTHER), vnd(m.total)]), ["Tổng", vnd(r.costs.bySource.PREVENTIVE), vnd(r.costs.bySource.CORRECTIVE), vnd(r.costs.bySource.OTHER), vnd(r.costs.total)]],
        [60, "*", "*", "*", "*"], ["left", "right", "right", "right", "right"]),
      ...(r.overdue.length ? [
        { text: `Việc bảo trì đang quá hạn (${r.overdue.length})`, style: "h2" },
        table(["Mã việc", "Hạn", "Trễ", "Máy", "Nội dung", "Người làm"], r.overdue.slice(0, 40).map((t) => [t.code, dDate(t.dueDate), `${t.daysLate} ngày`, `${t.asset} – ${t.assetName}`, t.title, t.assignee]), [70, 55, 45, 150, "*", 100]),
      ] : []),
      ...(r.materials.length ? [
        { text: "Vật tư dùng nhiều tiền nhất", style: "h2" },
        table(["Mã", "Tên vật tư", "Số lượng", "Thành tiền (đ)"], r.materials.slice(0, 15).map((m) => [m.code, m.name, `${numVi(m.qty, 2)} ${m.unit}`, vnd(m.value)]), [70, "*", 80, 100], ["left", "left", "right", "right"]),
      ] : []),
      { text: "Bảng đầy đủ từng máy, từng phiếu sửa và từng việc bảo trì nằm trong file Excel cùng kỳ.", style: "muted", margin: [0, 12, 0, 0] },
    ],
  };
}
