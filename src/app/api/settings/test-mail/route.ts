// Gửi thử 1 mail tới email của chính người đang đăng nhập, để kiểm tra tài khoản gửi mail
import { api } from "@/lib/api";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { AppError, badRequest } from "@/lib/errors";
import { sendDigests } from "@/lib/daily-digest";
import { appBaseUrl, mailLayout, mailSender, sendMail } from "@/lib/mail";

export const POST = api(["setting.manage"], async ({ req, user }) => {
  if (!mailSender()) throw badRequest("Chưa cài tài khoản gửi mail. Trên máy xưởng chạy may-xuong\\CAI-MAIL.bat.");
  // ?digest=1 → gửi ngay mail tổng hợp buổi sáng cho mọi người (không đợi tới giờ)
  if (req.nextUrl.searchParams.get("digest") === "1") {
    const r = await sendDigests();
    await audit(user, "MAIL_DIGEST", "Setting", null, `Gửi mail tổng hợp ngay: ${r.sent}/${r.people} người`);
    return { ok: true, ...r };
  }
  const me = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { email: true } });
  if (!me.email?.includes("@")) throw badRequest("Tài khoản của anh chưa có email. Vào Người dùng – phân quyền để điền email trước.");
  const base = await appBaseUrl();
  try {
    await sendMail({
      to: [me.email],
      subject: "[559] Mail thử từ phần mềm bảo trì",
      text: "Phần mềm 559 đã gửi mail được. Từ giờ các thông báo phiếu sửa chữa và lịch bảo trì sẽ gửi qua mail.",
      html: mailLayout("Gửi mail thành công", "<p>Phần mềm 559 đã gửi mail được. Từ giờ các thông báo phiếu sửa chữa và lịch bảo trì sẽ gửi qua mail.</p>", base || null),
    });
  } catch (e) {
    throw new AppError(502, `Gửi mail không được: ${e instanceof Error ? e.message : e}`);
  }
  await audit(user, "MAIL_TEST", "Setting", null, `Gửi mail thử tới ${me.email}`);
  return { ok: true, to: me.email };
});
