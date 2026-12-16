import { api, pageParams, parseBody } from "@/lib/api";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { toolSchema } from "@/lib/validators";
import { toolWhere } from "@/lib/tool-query";
import { createToolCode } from "@/lib/tool-apply";

const SORTS: Record<string, object> = {
  code: { code: "asc" }, "-code": { code: "desc" }, name: { name: "asc" }, "-name": { name: "desc" },
  "-value": { value: { sort: "desc", nulls: "last" } }, value: { value: { sort: "asc", nulls: "last" } },
  "-quantity": { quantity: "desc" }, quantity: { quantity: "asc" }, inServiceDate: { inServiceDate: { sort: "asc", nulls: "last" } }, "-inServiceDate": { inServiceDate: { sort: "desc", nulls: "last" } },
};

// Danh sách công cụ dụng cụ, có tổng hợp theo khu vực và tình trạng
export const GET = api(["asset.view"], async ({ req }) => {
  const sp = req.nextUrl.searchParams;
  const { skip, take, page, pageSize } = pageParams(req);
  const where = toolWhere(sp);
  const orderBy = [SORTS[sp.get("sort") ?? ""] ?? { code: "asc" }, { id: "asc" }];
  const [total, items, agg, byStatus, sections, usedBy, review] = await Promise.all([
    prisma.tool.count({ where }),
    prisma.tool.findMany({ where, skip, take, orderBy: orderBy as never }),
    prisma.tool.aggregate({ where, _sum: { quantity: true, damagedQty: true, value: true } }),
    prisma.tool.groupBy({ by: ["status"], where, _count: true, _sum: { quantity: true } }),
    prisma.tool.groupBy({ by: ["section"], where: { section: { not: null } }, _min: { id: true } }),
    prisma.tool.findMany({ distinct: ["usedBy"], where: { usedBy: { not: null } }, select: { usedBy: true }, orderBy: { usedBy: "asc" } }),
    prisma.tool.count({ where: { needsReview: { not: null } } }),
  ]);
  // Khu vực lớn (bỏ phần khu con sau dấu ›), theo thứ tự xuất hiện trên sổ
  const top = [...new Set(sections.sort((a, b) => (a._min.id ?? 0) - (b._min.id ?? 0)).map((s) => s.section!.split(" › ")[0]))];
  return {
    total, page, pageSize, items,
    summary: {
      quantity: agg._sum.quantity ?? 0,
      damagedQty: agg._sum.damagedQty ?? 0,
      value: Number(agg._sum.value ?? 0),
      byStatus: Object.fromEntries(byStatus.map((s) => [s.status, { rows: s._count, quantity: s._sum.quantity ?? 0 }])),
    },
    sections: top,
    usedBy: usedBy.map((u) => u.usedBy),
    reviewCount: review,
  };
});

export const POST = api(["asset.create"], async ({ req, user }) => {
  const { clearReview: _c, ...d } = await parseBody(req, toolSchema);
  void _c;
  const t = await prisma.$transaction(async (tx) => {
    const t = await tx.tool.create({ data: { ...d, code: await createToolCode(tx), damagedQty: Math.min(d.damagedQty, d.quantity) } });
    await audit(user, "TOOL_CREATE", "Tool", t.id, `Thêm công cụ dụng cụ ${t.code} – ${t.name}`, null, d, tx);
    return t;
  });
  return { id: t.id };
});
