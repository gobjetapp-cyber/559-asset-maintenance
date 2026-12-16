"use client";
// Trang in tem QR dán lên máy. Quét tem bằng camera điện thoại sẽ mở hồ sơ máy.
import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, Printer, TriangleAlert } from "lucide-react";
import { useFetch } from "@/lib/client";
import { Button, Card, Empty, ErrorBox, PageHeader, Select, Spinner } from "@/components/ui";

type LabelItem = {
  id: number; code: string; name: string; model: string | null; serialNumber: string | null;
  category: { name: string }; location: { name: string } | null; department: { name: string } | null;
  url: string; svg: string;
};
type LabelData = { base: string; isLocalOnly: boolean; companyName: string; items: LabelItem[] };

// Kích thước tem khi in (mm)
const SIZES = {
  small: { label: "Nhỏ 40 × 50 mm", w: 40, qr: 30 },
  medium: { label: "Vừa 60 × 75 mm", w: 60, qr: 46 },
  large: { label: "Lớn 90 × 110 mm", w: 90, qr: 70 },
} as const;
type SizeKey = keyof typeof SIZES;

export function QrLabels({ query, backHref, backLabel }: { query: string; backHref: string; backLabel: string }) {
  const { data, error, reload } = useFetch<LabelData>(`/api/assets/qr${query}`);
  const [size, setSize] = useState<SizeKey>("medium");
  const sz = SIZES[size];

  return (
    <div>
      <div className="no-print">
        <PageHeader
          title="In tem QR thiết bị"
          sub="Dán tem lên máy. Công nhân mở camera điện thoại quét tem là vào hồ sơ máy, lịch sử và nút Báo hỏng."
          actions={
            <>
              <Link href={backHref}><Button variant="secondary"><ArrowLeft className="h-4 w-4" /> {backLabel}</Button></Link>
              <Select className="w-44" value={size} onChange={(e) => setSize(e.target.value as SizeKey)} aria-label="Cỡ tem">
                {Object.entries(SIZES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </Select>
              <Button onClick={() => window.print()} disabled={!data?.items.length}><Printer className="h-4 w-4" /> In tem</Button>
            </>
          }
        />
        {data?.isLocalOnly && (
          <div className="mb-3 flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              Tem đang trỏ tới <b>{data.base}</b>, chỉ mở được trên chính máy chủ, điện thoại quét sẽ không vào được.
              Hãy mở phần mềm bằng địa chỉ IP trong mạng nội bộ (ví dụ http://192.168.1.10:3559) rồi in lại, hoặc khai báo
              PUBLIC_BASE_URL trong file .env.
            </div>
          </div>
        )}
        {data && data.items.length > 0 && (
          <p className="mb-3 text-sm text-slate-600">
            {data.items.length} tem · Khi in nên chọn khổ A4, lề nhỏ, tỷ lệ 100%. Mã trên tem trỏ tới {data.base}/m/…
          </p>
        )}
      </div>

      {error ? <ErrorBox message={error} onRetry={reload} /> : !data ? <Spinner /> : !data.items.length ? <Card><Empty text="Không có thiết bị nào để in tem" /></Card> : (
        <div className="grid justify-start gap-[3mm] print:gap-[2mm]" style={{ gridTemplateColumns: `repeat(auto-fill, ${sz.w}mm)` }}>
          {data.items.map((a) => (
            <div
              key={a.id}
              className="flex break-inside-avoid flex-col items-center rounded-md border-2 border-navy-900 bg-white p-[2mm] text-center text-navy-900"
              style={{ width: `${sz.w}mm` }}
            >
              <div className="w-full truncate text-[2.6mm] font-semibold uppercase tracking-wide">{data.companyName}</div>
              {/* SVG do máy chủ tạo bằng thư viện qrcode, chỉ chứa hình mã QR */}
              <div className="my-[1mm]" style={{ width: `${sz.qr}mm`, height: `${sz.qr}mm` }} dangerouslySetInnerHTML={{ __html: a.svg }} />
              <div className="text-[4mm] font-bold leading-tight">{a.code}</div>
              <div className="line-clamp-2 w-full text-[2.8mm] leading-tight">{a.name}</div>
              {size !== "small" && (
                <div className="mt-[0.5mm] w-full truncate text-[2.4mm] text-slate-600">
                  {[a.location?.name, a.model, a.serialNumber && `S/N ${a.serialNumber}`].filter(Boolean).join(" · ")}
                </div>
              )}
              {size === "large" && <div className="mt-[1mm] text-[2.6mm]">Quét mã để xem hồ sơ máy và báo hỏng</div>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
