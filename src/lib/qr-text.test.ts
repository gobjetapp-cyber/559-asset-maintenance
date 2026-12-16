import { describe, expect, it } from "vitest";
import { assetQrUrl, codeFromScan } from "./qr-text";

describe("tem QR", () => {
  it("tạo đường dẫn từ mã máy", () => {
    expect(assetQrUrl("http://192.168.1.10:3559/", "MG-01")).toBe("http://192.168.1.10:3559/m/MG-01");
    expect(assetQrUrl("http://x", "MÁY 1")).toBe("http://x/m/M%C3%81Y%201");
  });
  it("đọc lại mã từ nội dung quét", () => {
    expect(codeFromScan("http://192.168.1.10:3559/m/MG-01")).toBe("MG-01");
    expect(codeFromScan(assetQrUrl("https://bt.559.vn", "MÁY 1"))).toBe("MÁY 1");
    expect(codeFromScan("http://x/m/MG-02?utm=1")).toBe("MG-02");
  });
  it("giữ nguyên mã gõ tay", () => {
    expect(codeFromScan("  ms-03 ")).toBe("ms-03");
  });
});
