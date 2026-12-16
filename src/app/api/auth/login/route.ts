import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { login } from "@/lib/auth";
import { errorResponse } from "@/lib/api";

const schema = z.object({
  username: z.string().trim().min(1, "Nhập tên đăng nhập").max(50),
  password: z.string().min(1, "Nhập mật khẩu").max(200),
});

export async function POST(req: NextRequest) {
  try {
    const body = schema.parse(await req.json().catch(() => ({})));
    const user = await login(body.username, body.password);
    return NextResponse.json({ ok: true, mustChangePassword: user.mustChangePassword });
  } catch (e) {
    return errorResponse(e);
  }
}
