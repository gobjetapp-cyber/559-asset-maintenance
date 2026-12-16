import { api } from "@/lib/api";
import { prisma } from "@/lib/db";

// Danh sách chọn cho các ô chọn (nhóm, vị trí, bộ phận, nhà cung cấp, người dùng, thiết bị)
export const GET = api(null, async ({ req }) => {
  const want = (req.nextUrl.searchParams.get("only") ?? "categories,locations,departments,suppliers,users,assets").split(",");
  const out: Record<string, unknown> = {};
  if (want.includes("categories"))
    out.categories = await prisma.assetCategory.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, code: true, name: true } });
  if (want.includes("locations"))
    out.locations = await prisma.location.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, code: true, name: true } });
  if (want.includes("departments"))
    out.departments = await prisma.department.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, code: true, name: true } });
  if (want.includes("suppliers"))
    out.suppliers = await prisma.supplier.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, code: true, name: true } });
  if (want.includes("users"))
    out.users = await prisma.user.findMany({
      where: { isActive: true },
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true, role: { select: { code: true, name: true } } },
    });
  if (want.includes("assets"))
    out.assets = await prisma.asset.findMany({
      where: { status: { not: "DISPOSED" } },
      orderBy: { code: "asc" },
      select: { id: true, code: true, name: true, status: true, categoryId: true },
    });
  if (want.includes("spareParts"))
    out.spareParts = await prisma.sparePart.findMany({
      where: { isActive: true },
      orderBy: { code: "asc" },
      select: { id: true, code: true, name: true, unit: true, quantityOnHand: true, unitPrice: true, minQuantity: true, trackLife: true },
    });
  if (want.includes("templates"))
    out.templates = await prisma.checklistTemplate.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true, categoryId: true } });
  return out;
});
