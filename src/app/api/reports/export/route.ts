import { api } from "@/lib/api";
import { prisma } from "@/lib/db";
import { badRequest } from "@/lib/errors";
import { buildReport, parseReportFilter } from "@/lib/reports";
import { reportPdf, reportSheets } from "@/lib/report-export";
import { buildWorkbook, fileResponse, stamp, XLSX_MIME } from "@/lib/excel";
import { PDF_MIME, renderPdf } from "@/lib/pdf";
import { getSettings } from "@/lib/settings";

// Xuất báo cáo ra Excel (đầy đủ) hoặc PDF (tóm tắt để in, gửi)
export const GET = api(["report.export"], async ({ req }) => {
  const sp = req.nextUrl.searchParams;
  const format = sp.get("format") ?? "xlsx";
  if (format !== "xlsx" && format !== "pdf") throw badRequest("Định dạng không hợp lệ");
  const f = parseReportFilter(sp);
  const [report, settings, cat, dept] = await Promise.all([
    buildReport(f),
    getSettings(),
    f.categoryId ? prisma.assetCategory.findUnique({ where: { id: f.categoryId }, select: { name: true } }) : null,
    f.departmentId ? prisma.department.findUnique({ where: { id: f.departmentId }, select: { name: true } }) : null,
  ]);
  const scope = { company: settings.company_name, categoryName: cat?.name ?? null, departmentName: dept?.name ?? null };
  const name = `bao-cao-bao-tri-${report.filter.from}_${report.filter.to}-${stamp()}`;
  if (format === "pdf") return fileResponse(await renderPdf(reportPdf(report, scope)), `${name}.pdf`, PDF_MIME);
  return fileResponse(await buildWorkbook(reportSheets(report, scope)), `${name}.xlsx`, XLSX_MIME);
});
