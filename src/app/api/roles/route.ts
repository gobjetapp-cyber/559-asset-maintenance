import { api } from "@/lib/api";
import { prisma } from "@/lib/db";

export const GET = api(["role.manage", "user.manage"], async () => {
  const [roles, permissions] = await Promise.all([
    prisma.role.findMany({ orderBy: { id: "asc" }, include: { permissions: { select: { permission: { select: { code: true } } } }, _count: { select: { users: true } } } }),
    prisma.permission.findMany({ orderBy: [{ module: "asc" }, { id: "asc" }] }),
  ]);
  return {
    roles: roles.map((r) => ({ id: r.id, code: r.code, name: r.name, description: r.description, users: r._count.users, permissions: r.permissions.map((p) => p.permission.code) })),
    permissions,
  };
});
