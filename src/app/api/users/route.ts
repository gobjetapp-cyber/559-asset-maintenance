import { z } from "zod";
import { api, parseBody } from "@/lib/api";
import { prisma } from "@/lib/db";
import { hashPassword, validatePasswordStrength } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { badRequest, conflict } from "@/lib/errors";
import { optId, optText, reqId, reqText } from "@/lib/validators";

const userSelect = {
  id: true, username: true, fullName: true, employeeCode: true, jobTitle: true, email: true, phone: true, isActive: true, lastLoginAt: true, createdAt: true, lockedUntil: true,
  role: { select: { id: true, code: true, name: true } },
  department: { select: { id: true, name: true } },
} as const;

export const GET = api(["user.manage", "role.manage"], async () => {
  const items = await prisma.user.findMany({ orderBy: [{ isActive: "desc" }, { role: { id: "asc" } }, { fullName: "asc" }], select: userSelect });
  return { items };
});

const createSchema = z.object({
  username: z.string().trim().toLowerCase().min(3, "Tên đăng nhập ít nhất 3 ký tự").max(50).regex(/^[a-z0-9._-]+$/, "Tên đăng nhập chỉ gồm chữ thường không dấu, số, dấu . _ -"),
  fullName: reqText("họ tên", 150),
  roleId: reqId("vai trò"),
  departmentId: optId,
  email: optText(150),
  phone: optText(30),
  password: z.string().min(1, "Nhập mật khẩu ban đầu"),
});

export const POST = api(["user.manage"], async ({ req, user }) => {
  const d = await parseBody(req, createSchema);
  const weak = validatePasswordStrength(d.password);
  if (weak) throw badRequest(weak);
  if (await prisma.user.findUnique({ where: { username: d.username } })) throw conflict(`Tên đăng nhập ${d.username} đã có`);
  const { password, ...rest } = d;
  const u = await prisma.user.create({ data: { ...rest, passwordHash: await hashPassword(password), mustChangePassword: true } });
  await audit(user, "USER_CREATE", "User", u.id, `Tạo tài khoản ${u.username} (${u.fullName})`, null, rest);
  return { id: u.id };
});
