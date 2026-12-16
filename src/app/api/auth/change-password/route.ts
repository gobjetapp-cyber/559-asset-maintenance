import bcrypt from "bcryptjs";
import { z } from "zod";
import { api, parseBody } from "@/lib/api";
import { prisma } from "@/lib/db";
import { hashPassword, validatePasswordStrength } from "@/lib/auth";
import { badRequest } from "@/lib/errors";
import { audit } from "@/lib/audit";

const schema = z.object({
  currentPassword: z.string().min(1, "Nhập mật khẩu hiện tại"),
  newPassword: z.string().min(1, "Nhập mật khẩu mới").max(200),
});

export const POST = api(null, async ({ req, user }) => {
  const body = await parseBody(req, schema);
  const u = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
  if (!(await bcrypt.compare(body.currentPassword, u.passwordHash))) throw badRequest("Mật khẩu hiện tại không đúng");
  const weak = validatePasswordStrength(body.newPassword);
  if (weak) throw badRequest(weak);
  if (body.currentPassword === body.newPassword) throw badRequest("Mật khẩu mới phải khác mật khẩu cũ");
  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: await hashPassword(body.newPassword), mustChangePassword: false },
  });
  await audit(user, "CHANGE_PASSWORD", "User", user.id, "Đổi mật khẩu");
  return { ok: true };
});
