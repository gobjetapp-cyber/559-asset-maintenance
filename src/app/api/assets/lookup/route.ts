import { api } from "@/lib/api";
import { prisma } from "@/lib/db";
import { badRequest, notFound } from "@/lib/errors";
import { codeFromScan } from "@/lib/qr-text";

// Tìm máy theo mã (dùng khi quét QR hoặc gõ mã trên tem)
export const GET = api(["asset.view"], async ({ req }) => {
  const raw = req.nextUrl.searchParams.get("code")?.trim();
  if (!raw) throw badRequest("Thiếu mã tài sản");
  // Chấp nhận cả nội dung QR đầy đủ (…/m/MÃ) lẫn mã gõ tay
  const code = codeFromScan(raw);
  const asset = await prisma.asset.findFirst({
    where: { code: { equals: code, mode: "insensitive" } },
    select: { id: true, code: true, name: true, status: true },
  });
  if (!asset) throw notFound(`Máy có mã ${code}`);
  return asset;
});
