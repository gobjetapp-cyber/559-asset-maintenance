import "server-only";
import { z } from "zod";
import { prisma } from "./db";
import { codeField, optText, reqText } from "./validators";
import { badRequest } from "./errors";

const base = { code: codeField("mã"), name: reqText("tên", 200), isActive: z.boolean().optional() };

export const CATALOGS = {
  categories: {
    label: "Nhóm tài sản",
    schema: z.object({ ...base, description: optText(500), sortOrder: z.coerce.number().int().min(0).max(9999).optional() }),
    delegate: () => prisma.assetCategory,
    usage: (id: number) => prisma.asset.count({ where: { categoryId: id } }),
    order: [{ sortOrder: "asc" }, { name: "asc" }],
  },
  locations: {
    label: "Vị trí",
    schema: z.object({ ...base, description: optText(500) }),
    delegate: () => prisma.location,
    usage: (id: number) => prisma.asset.count({ where: { locationId: id } }),
    order: [{ name: "asc" }],
  },
  departments: {
    label: "Bộ phận",
    schema: z.object({ ...base }),
    delegate: () => prisma.department,
    usage: async (id: number) =>
      (await prisma.asset.count({ where: { departmentId: id } })) +
      (await prisma.user.count({ where: { departmentId: id } })) +
      (await prisma.repairRequest.count({ where: { departmentId: id } })),
    order: [{ name: "asc" }],
  },
  suppliers: {
    label: "Nhà cung cấp",
    schema: z.object({
      ...base,
      contactName: optText(150),
      phone: optText(30),
      email: z.union([z.literal(""), z.email("Email không hợp lệ")]).nullish().transform((v) => v || null),
      address: optText(500),
      taxCode: optText(30),
      note: optText(1000),
    }),
    delegate: () => prisma.supplier,
    usage: async (id: number) =>
      (await prisma.asset.count({ where: { supplierId: id } })) + (await prisma.sparePart.count({ where: { supplierId: id } })),
    order: [{ name: "asc" }],
  },
} as const;

export type CatalogType = keyof typeof CATALOGS;
export function getCatalog(type: string) {
  if (!(type in CATALOGS)) throw badRequest("Danh mục không tồn tại");
  return CATALOGS[type as CatalogType];
}
