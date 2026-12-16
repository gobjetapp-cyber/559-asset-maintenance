// Nội dung trong tem QR – dùng chung cho máy chủ, trang quét và kiểm thử

/** Đường dẫn mở hồ sơ máy khi quét mã */
export function assetQrUrl(base: string, code: string) {
  return `${base.replace(/\/+$/, "")}/m/${encodeURIComponent(code)}`;
}

/** Lấy mã tài sản từ nội dung quét được: đường dẫn …/m/MÃ hoặc mã gõ tay */
export function codeFromScan(raw: string) {
  const text = raw.trim();
  const m = text.match(/\/m\/([^/?#\s]+)/);
  if (!m) return text;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return m[1];
  }
}
