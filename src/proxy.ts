import { NextResponse, type NextRequest } from "next/server";

// Chặn trang khi chưa đăng nhập (kiểm tra kỹ quyền vẫn nằm ở từng API phía máy chủ)
export function proxy(request: NextRequest) {
  const hasSession = request.cookies.has("s559");
  const { pathname, search } = request.nextUrl;
  if (!hasSession && pathname !== "/login") {
    const url = new URL("/login", request.url);
    url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|icon|.*\\.(?:png|svg|jpg|ico)$).*)"],
};
