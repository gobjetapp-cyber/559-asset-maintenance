import "server-only";
import type { NextRequest } from "next/server";
import QRCode from "qrcode";
import { getSettings } from "./settings";

/**
 * Địa chỉ gốc in vào mã QR. Thứ tự ưu tiên:
 * 1. Cài đặt "public_base_url" (ví dụ http://192.168.1.10:3559)
 * 2. Biến môi trường PUBLIC_BASE_URL trong file .env
 * 3. Địa chỉ đang mở phần mềm
 */
export async function qrBaseUrl(req: NextRequest) {
  const s = await getSettings();
  const fromSetting = String(s.public_base_url || "").trim() || process.env.PUBLIC_BASE_URL?.trim() || "";
  let base = fromSetting;
  if (!base) {
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? req.nextUrl.host;
    const proto = req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol.replace(":", "");
    base = `${proto}://${host}`;
  }
  base = base.replace(/\/+$/, "");
  let hostname = "";
  try {
    hostname = new URL(base).hostname;
  } catch {
    hostname = "";
  }
  // localhost chỉ mở được trên chính máy chủ, điện thoại quét sẽ không vào được
  const isLocalOnly = ["localhost", "127.0.0.1", "::1", "[::1]", ""].includes(hostname);
  return { base, isLocalOnly };
}

export { assetQrUrl } from "./qr-text";

export function qrSvg(text: string) {
  return QRCode.toString(text, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#0b1f3a", light: "#ffffff" } });
}
