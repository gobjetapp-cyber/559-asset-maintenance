// Gửi 1 mail thử để kiểm tra tài khoản gửi mail (dùng trong CAI-MAIL.bat).
// Chạy: npx tsx --conditions=react-server scripts/thu-mail.ts <địa chỉ nhận>
import "dotenv/config";

async function main() {
  const to = process.argv[2];
  if (!to || !to.includes("@")) throw new Error("Thiếu địa chỉ nhận mail");
  const { sendMail, mailLayout, mailSender } = await import("../src/lib/mail");
  if (!mailSender()) throw new Error("Chưa có SMTP_USER / SMTP_PASS trong file .env");
  await sendMail({
    to: [to],
    subject: "[559] Mail thử từ phần mềm bảo trì",
    text: "Phần mềm 559 đã gửi mail được.",
    html: mailLayout("Gửi mail thành công", "<p>Phần mềm 559 đã gửi mail được. Từ giờ thông báo phiếu sửa chữa và lịch bảo trì sẽ gửi qua mail.</p>", null),
  });
  console.log(`Đã gửi mail thử tới ${to}. Mở hộp thư kiểm tra (xem cả mục Spam).`);
}
main().then(
  () => process.exit(0),
  (e) => {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("Gửi mail không được:", /Invalid login|535|Username and Password not accepted/i.test(msg) ? "sai địa chỉ Gmail hoặc mật khẩu ứng dụng (phải là mật khẩu ứng dụng 16 ký tự, không phải mật khẩu Gmail)." : msg);
    process.exit(1);
  },
);
