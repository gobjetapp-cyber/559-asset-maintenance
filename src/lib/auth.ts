import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import bcrypt from "bcryptjs";
import { prisma } from "./db";
import { AppError, forbidden } from "./errors";
import type { PermissionCode, RoleCode } from "./permissions";

export const SESSION_COOKIE = "s559";
const SESSION_HOURS = 12; // phiên đăng nhập 12 giờ (1 ca làm việc), tự gia hạn khi đang dùng
const MAX_FAILED = 5;
const LOCK_MINUTES = 15;

export type CurrentUser = {
  id: number;
  username: string;
  fullName: string;
  roleCode: RoleCode;
  roleName: string;
  departmentId: number | null;
  permissions: PermissionCode[];
  mustChangePassword: boolean;
};

const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

export async function hashPassword(pw: string) {
  return bcrypt.hash(pw, 10);
}

export function validatePasswordStrength(pw: string) {
  if (pw.length < 8) return "Mật khẩu phải có ít nhất 8 ký tự";
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) return "Mật khẩu phải có cả chữ và số";
  return null;
}

async function clientInfo() {
  const h = await headers();
  return {
    ip: (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "").trim() || null,
    userAgent: h.get("user-agent"),
  };
}

export async function login(username: string, password: string) {
  const user = await prisma.user.findUnique({ where: { username: username.trim().toLowerCase() } });
  const { ip, userAgent } = await clientInfo();
  const genericError = new AppError(401, "Sai tên đăng nhập hoặc mật khẩu");
  if (!user) {
    await bcrypt.compare(password, "$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinva"); // chống dò tên
    throw genericError;
  }
  if (!user.isActive) throw new AppError(403, "Tài khoản đã bị khóa. Liên hệ quản trị viên.");
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    const mins = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000);
    throw new AppError(429, `Nhập sai quá nhiều lần. Thử lại sau ${mins} phút.`);
  }
  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) {
    const failed = user.failedLogins + 1;
    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLogins: failed >= MAX_FAILED ? 0 : failed,
        lockedUntil: failed >= MAX_FAILED ? new Date(Date.now() + LOCK_MINUTES * 60000) : null,
      },
    });
    await prisma.auditLog.create({
      data: { userId: user.id, action: "LOGIN_FAILED", entityType: "User", entityId: String(user.id), ip },
    });
    throw genericError;
  }
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_HOURS * 3600_000);
  await prisma.$transaction([
    prisma.session.create({ data: { id: hashToken(token), userId: user.id, expiresAt, ip, userAgent } }),
    prisma.user.update({
      where: { id: user.id },
      data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() },
    }),
    prisma.auditLog.create({
      data: { userId: user.id, action: "LOGIN", entityType: "User", entityId: String(user.id), ip },
    }),
    prisma.session.deleteMany({ where: { expiresAt: { lt: new Date() } } }),
  ]);
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.COOKIE_SECURE === "true",
    path: "/",
    expires: expiresAt,
  });
  return user;
}

export async function logout() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await prisma.session.deleteMany({ where: { id: hashToken(token) } });
  jar.delete(SESSION_COOKIE);
}

export async function getCurrentUser(): Promise<CurrentUser | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const session = await prisma.session.findUnique({
    where: { id: hashToken(token) },
    include: {
      user: { include: { role: { include: { permissions: { include: { permission: true } } } } } },
    },
  });
  if (!session || session.expiresAt < new Date() || !session.user.isActive) return null;
  // Gia hạn phiên nếu còn dưới một nửa thời gian
  if (session.expiresAt.getTime() - Date.now() < (SESSION_HOURS / 2) * 3600_000) {
    await prisma.session.update({
      where: { id: session.id },
      data: { expiresAt: new Date(Date.now() + SESSION_HOURS * 3600_000), lastSeenAt: new Date() },
    });
  }
  const u = session.user;
  return {
    id: u.id,
    username: u.username,
    fullName: u.fullName,
    roleCode: u.role.code as RoleCode,
    roleName: u.role.name,
    departmentId: u.departmentId,
    permissions: u.role.permissions.map((rp) => rp.permission.code as PermissionCode),
    mustChangePassword: u.mustChangePassword,
  };
}

export function can(user: CurrentUser, perm: PermissionCode) {
  return user.permissions.includes(perm);
}

export function assertCan(user: CurrentUser, ...perms: PermissionCode[]) {
  if (!perms.some((p) => user.permissions.includes(p))) throw forbidden();
}
