import { z } from "zod";
import { api, idParam, parseBody } from "@/lib/api";
import { prisma } from "@/lib/db";
import { hashPassword, validatePasswordStrength } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { badRequest, notFound } from "@/lib/errors";
import { optId, optText, reqId, reqText } from "@/lib/validators";

const schema = z.object({
  fullName: reqText("họ tên", 150),
  roleId: reqId("vai trò"),
  departmentId: optId,
  email: optText(150),
  phone: optText(30),
  isActive: z.boolean(),
  newPassword: z.string().optional(),
  unlock: z.boolean().optional(),
});

export const PATCH = api(["user.manage"], async ({ req, params, user }) => {
  const id = idParam(params);
  const d = await parseBody(req, schema);
  const old = await prisma.user.findUnique({ where: { id }, include: { role: true } });
  if (!old) throw notFound("Tài khoản");
  if (id === user.id && !d.isActive) throw badRequest("Không thể tự khóa tài khoản của chính mình");
  const newRole = await prisma.role.findUnique({ where: { id: d.roleId } });
  if (!newRole) throw badRequest("Vai trò không hợp lệ");
  // Không để hệ thống mất hết quản trị viên
  if (old.role.code === "ADMIN" && (newRole.code !== "ADMIN" || !d.isActive)) {
    const admins = await prisma.user.count({ where: { role: { code: "ADMIN" }, isActive: true, id: { not: id } } });
    if (admins === 0) throw badRequest("Phải còn ít nhất 1 quản trị viên đang hoạt động");
  }
  const data: Record<string, unknown> = {
    fullName: d.fullName, roleId: d.roleId, departmentId: d.departmentId, email: d.email, phone: d.phone, isActive: d.isActive,
  };
  if (d.newPassword) {
    const weak = validatePasswordStrength(d.newPassword);
    if (weak) throw badRequest(weak);
    data.passwordHash = await hashPassword(d.newPassword);
    data.mustChangePassword = true;
  }
  if (d.unlock) {
    data.lockedUntil = null;
    data.failedLogins = 0;
  }
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id }, data });
    // Khóa tài khoản / đặt lại mật khẩu / đổi vai trò → đăng xuất mọi phiên
    if (!d.isActive || d.newPassword || old.roleId !== d.roleId) await tx.session.deleteMany({ where: { userId: id } });
    const { newPassword: np, ...log } = d;
    await audit(user, "USER_UPDATE", "User", id, `Sửa tài khoản ${old.username}${np ? " (đặt lại mật khẩu)" : ""}`, { fullName: old.fullName, roleId: old.roleId, isActive: old.isActive }, log, tx);
  });
  return { ok: true };
});
