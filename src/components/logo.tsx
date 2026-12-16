"use client";
import { useEffect, useRef, useState } from "react";
import { cn } from "./ui";

/**
 * Logo gốc của 559 (file public/logo-559.png). Hiển thị nguyên bản trên nền trắng,
 * giữ đúng tỉ lệ, không cắt, không đổi màu. Chưa có file → hiện chữ "559" tạm.
 */
export function Logo559({ className }: { className?: string }) {
  const [ok, setOk] = useState(true);
  const img = useRef<HTMLImageElement>(null);
  // Ảnh lỗi có thể xảy ra trước khi trang sẵn sàng (sự kiện onError bị lỡ) → kiểm tra lại khi gắn vào trang
  useEffect(() => {
    const el = img.current;
    if (el && el.complete && el.naturalWidth === 0) setOk(false);
  }, []);
  return (
    <div className={cn("flex items-center justify-center overflow-hidden rounded-lg bg-white", className)}>
      {ok ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img ref={img} src="/logo-559.png" alt="559 Investments Laundry" className="h-full w-full object-contain" onError={() => setOk(false)} />
      ) : (
        <span className="font-extrabold text-brand-600">559</span>
      )}
    </div>
  );
}
