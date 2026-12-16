import { z } from "zod";
import { api, idParam, parseBody } from "@/lib/api";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { badRequest, notFound } from "@/lib/errors";

const schema = z.object({ permissions: z.array(z.string()).max(200) });

export const PUT = api(["role.manage"], async ({ req, params, user }) => {
  const id = idParam(params);
  const { permissions } = await parseBody(req, schema);
  const role = await prisma.role.findUnique({ where: { id }, include: { permissions: { include: { permission: true } } } });
  if (!role) throw notFound("Vai trò");
  if (role.code === "ADMIN" && (!permissions.includes("role.manage") || !permissions.includes("user.manage")))
    throw badRequest("Vai trò Quản trị phải giữ quyền quản lý tài khoản và phân quyền");
  const all = await prisma.permission.findMany({ where: { code: { in: permissions } } });
  await prisma.$transaction(async (tx) => {
    await tx.rolePermission.deleteMany({ where: { roleId: id } });
    await tx.rolePermission.createMany({ data: all.map((p) => ({ roleId: id, permissionId: p.id })) });
    await audit(user, "ROLE_PERMISSIONS", "Role", id, `Cập nhật quyền vai trò ${role.name}`, role.permissions.map((p) => p.permission.code), all.map((p) => p.code), tx);
  });
  return { ok: true };
});
