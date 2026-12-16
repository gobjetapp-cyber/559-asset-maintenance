import { api } from "@/lib/api";
import { buildReport, parseReportFilter } from "@/lib/reports";

// Số liệu báo cáo – KPI theo kỳ, nhóm máy, bộ phận
export const GET = api(["report.view"], async ({ req }) => buildReport(parseReportFilter(req.nextUrl.searchParams)));
