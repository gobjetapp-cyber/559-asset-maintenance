"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Camera, CheckCircle2, QrCode, Send, X } from "lucide-react";
import { api, ApiError, shrinkImage, useFetch } from "@/lib/client";
import { useOptions } from "@/components/shared";
import { Button, Card, Field, PageHeader, Select, StatusBadge, Textarea, cn } from "@/components/ui";
import { REPAIR_STATUS } from "@/lib/labels";
import { dateTime } from "@/lib/format";

const SEV = [
  { v: "LOW", label: "Nhẹ", sub: "Máy vẫn chạy tốt", c: "border-slate-300 bg-slate-50" },
  { v: "MEDIUM", label: "Trung bình", sub: "Chạy được nhưng có lỗi", c: "border-amber-300 bg-amber-50" },
  { v: "HIGH", label: "Nặng", sub: "Ảnh hưởng sản xuất", c: "border-orange-400 bg-orange-50" },
  { v: "CRITICAL", label: "Khẩn cấp", sub: "Nguy hiểm / dừng chuyền", c: "border-red-500 bg-red-50" },
];

type Mine = { items: { id: number; code: string; status: string; detectedAt: string; description: string; asset: { code: string; name: string } }[] };

export default function ReportForm() {
  const sp = useSearchParams();
  const opts = useOptions("assets");
  const mine = useFetch<Mine>("/api/repairs?mine=1&pageSize=5");
  const [assetId, setAssetId] = useState(sp.get("asset") ?? "");
  const [desc, setDesc] = useState("");
  const [severity, setSeverity] = useState("MEDIUM");
  const [stopped, setStopped] = useState(true);
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ id: number; code: string } | null>(null);
  const [dup, setDup] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const asset = opts.assets?.find((a) => String(a.id) === assetId);

  async function submit() {
    setBusy(true);
    setDup(null);
    try {
      const r = await api<{ id: number; code: string }>("/api/repairs", { method: "POST", json: { assetId: Number(assetId), description: desc, severity, machineStopped: stopped } });
      if (files.length) {
        const fd = new FormData();
        fd.set("entityType", "REPAIR_INCIDENT");
        fd.set("entityId", String(r.id));
        for (const f of files) fd.append("files", await shrinkImage(f));
        try {
          await api("/api/attachments", { method: "POST", body: fd });
        } catch (e) {
          toast.error("Phiếu đã gửi nhưng chưa tải được ảnh: " + (e as Error).message);
        }
      }
      setDone(r);
      mine.reload();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) setDup(e.message);
      else toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (done)
    return (
      <Card className="mx-auto max-w-lg p-6 text-center">
        <CheckCircle2 className="mx-auto h-14 w-14 text-emerald-500" />
        <h2 className="mt-2 text-xl font-bold text-navy-900">Đã gửi báo hỏng</h2>
        <p className="mt-1 text-slate-600">Mã phiếu <b>{done.code}</b>. Bộ phận bảo trì đã nhận được thông báo.</p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Link href={`/sua-chua/${done.id}`}><Button variant="secondary">Xem phiếu</Button></Link>
          <Button onClick={() => { setDone(null); setDesc(""); setFiles([]); setAssetId(""); setSeverity("MEDIUM"); setStopped(true); }}>Báo hỏng máy khác</Button>
        </div>
      </Card>
    );

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Báo hỏng thiết bị" sub="Chọn máy, mô tả sự cố, chụp ảnh rồi bấm Gửi" />
      <Card className="space-y-4 p-4">
        <div>
          <div className="mb-1 flex items-center justify-between">
            <span className="text-sm font-medium text-slate-700">1. Máy bị hỏng <span className="text-red-600">*</span></span>
            <Link href="/quet-qr?for=bao-hong" className="inline-flex items-center gap-1 text-sm text-brand-700"><QrCode className="h-4 w-4" /> Quét mã QR trên máy</Link>
          </div>
          <Select className="h-12 text-base" value={assetId} onChange={(e) => setAssetId(e.target.value)}>
            <option value="">— Chọn máy —</option>
            {opts.assets?.map((a) => <option key={a.id} value={a.id}>{a.code} – {a.name}</option>)}
          </Select>
          {asset?.status === "BROKEN" && <p className="mt-1 text-sm text-amber-700">Máy này đang được ghi nhận hỏng, có thể đã có phiếu.</p>}
        </div>
        <Field label="2. Mô tả sự cố" required>
          <Textarea rows={4} className="text-base" value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Ví dụ: Máy rung mạnh và kêu to khi vắt, có mùi khét" />
        </Field>
        <div>
          <span className="mb-1 block text-sm font-medium text-slate-700">3. Mức độ</span>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {SEV.map((s) => (
              <button key={s.v} onClick={() => setSeverity(s.v)} className={cn("rounded-lg border-2 p-2 text-left", severity === s.v ? s.c + " ring-2 ring-brand-500" : "border-slate-200 bg-white")}>
                <div className="font-semibold">{s.label}</div>
                <div className="text-xs text-slate-500">{s.sub}</div>
              </button>
            ))}
          </div>
        </div>
        <div>
          <span className="mb-1 block text-sm font-medium text-slate-700">4. Máy có phải dừng không?</span>
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => setStopped(true)} className={cn("h-12 rounded-lg border-2 font-medium", stopped ? "border-red-500 bg-red-50 text-red-700" : "border-slate-200")}>Phải dừng máy</button>
            <button onClick={() => setStopped(false)} className={cn("h-12 rounded-lg border-2 font-medium", !stopped ? "border-emerald-500 bg-emerald-50 text-emerald-700" : "border-slate-200")}>Vẫn chạy được</button>
          </div>
        </div>
        <div>
          <span className="mb-1 block text-sm font-medium text-slate-700">5. Ảnh / video (nếu có)</span>
          <input ref={input} type="file" accept="image/*,video/*" multiple capture="environment" className="hidden"
            onChange={(e) => { setFiles((f) => [...f, ...Array.from(e.target.files ?? [])].slice(0, 6)); e.target.value = ""; }} />
          <div className="flex flex-wrap gap-2">
            {files.map((f, i) => (
              <div key={i} className="relative h-20 w-20 overflow-hidden rounded-lg border bg-slate-50 text-xs">
                {f.type.startsWith("image/") ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={URL.createObjectURL(f)} alt="" className="h-full w-full object-cover" />
                ) : <div className="p-1">{f.name}</div>}
                <button className="absolute right-0.5 top-0.5 rounded bg-white/90 p-0.5" aria-label="Bỏ ảnh" onClick={() => setFiles(files.filter((_, j) => j !== i))}><X className="h-3 w-3" /></button>
              </div>
            ))}
            {files.length < 6 && (
              <button onClick={() => input.current?.click()} className="flex h-20 w-20 flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-300 text-slate-500">
                <Camera className="h-6 w-6" /><span className="text-xs">Chụp</span>
              </button>
            )}
          </div>
        </div>
        {dup && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            {dup} <Link className="font-medium underline" href={`/sua-chua?assetId=${assetId}&status=open`}>Mở phiếu đang có</Link>
          </div>
        )}
        <Button size="lg" className="w-full justify-center" loading={busy} disabled={!assetId || desc.trim().length < 2} onClick={submit}>
          <Send className="h-5 w-5" /> Gửi báo hỏng
        </Button>
      </Card>
      {!!mine.data?.items.length && (
        <Card className="mt-4">
          <div className="border-b border-slate-100 px-4 py-2 text-sm font-semibold text-navy-900">Phiếu gần đây của tôi</div>
          <ul className="divide-y divide-slate-100">
            {mine.data.items.map((r) => (
              <li key={r.id}>
                <Link href={`/sua-chua/${r.id}`} className="flex items-center justify-between gap-2 px-4 py-2 text-sm hover:bg-slate-50">
                  <div className="min-w-0"><b>{r.asset.code}</b> <span className="text-slate-600">{r.description}</span><div className="text-xs text-slate-400">{r.code} · {dateTime(r.detectedAt)}</div></div>
                  <StatusBadge map={REPAIR_STATUS} value={r.status} />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
