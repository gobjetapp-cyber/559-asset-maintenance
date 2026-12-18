import { api } from "@/lib/api";
import { badRequest } from "@/lib/errors";
import { sendPush } from "@/lib/push";

// Gửi thử 1 thông báo tới mọi thiết bị của tôi đã bật
export const POST = api(null, async ({ user }) => {
  const sent = await sendPush([user.id], { title: "559 – Thông báo thử", body: "Điện thoại của bạn đã nhận được thông báo từ phần mềm bảo trì.", link: "/thong-bao", tag: "thu" });
  if (!sent) throw badRequest("Chưa gửi được: thiết bị chưa bật nhận thông báo");
  return { sent };
});
