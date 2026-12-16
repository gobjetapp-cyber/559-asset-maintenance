"use client";
// Quét tem QR trên máy bằng điện thoại → mở hồ sơ máy (hoặc phiếu báo hỏng khi ?for=bao-hong)
import { Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Camera, CameraOff, ImageUp, Keyboard, QrCode } from "lucide-react";
import jsQR from "jsqr";
import { api } from "@/lib/client";
import { Button, Card, ErrorBox, Field, Input, PageHeader, Spinner } from "@/components/ui";

const noSubscribe = () => () => {};

type Found = { id: number; code: string; name: string };
type Detector = { detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]> };

/** Dùng bộ đọc mã có sẵn của trình duyệt (Chrome Android) nếu có, không thì dùng jsQR */
function makeDetector(): Detector | null {
  const BD = (globalThis as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
  if (!BD) return null;
  try {
    return new BD({ formats: ["qr_code"] });
  } catch {
    return null;
  }
}

async function decodeFrom(source: CanvasImageSource, w: number, h: number, canvas: HTMLCanvasElement, detector: Detector | null) {
  if (detector) {
    try {
      const r = await detector.detect(source);
      if (r[0]?.rawValue) return r[0].rawValue;
      return null;
    } catch {
      /* chuyển sang jsQR */
    }
  }
  // Thu nhỏ ảnh lớn cho nhanh
  const scale = Math.min(1, 1000 / Math.max(w, h));
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return jsQR(img.data, img.width, img.height, { inversionAttempts: "attemptBoth" })?.data ?? null;
}

function Scanner() {
  const router = useRouter();
  const sp = useSearchParams();
  const forReport = sp.get("for") === "bao-hong";
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const busyRef = useRef(false);
  const [camOn, setCamOn] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [looking, setLooking] = useState(false);
  const [code, setCode] = useState("");
  // Camera trên trình duyệt chỉ dùng được khi chạy https (hoặc localhost)
  const canCamera = useSyncExternalStore(
    noSubscribe,
    () => window.isSecureContext && !!navigator.mediaDevices?.getUserMedia,
    () => true,
  );

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCamOn(false);
  }, []);
  useEffect(() => stop, [stop]);

  const open = useCallback(
    async (text: string) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setLooking(true);
      setMsg(null);
      try {
        const a = await api<Found>(`/api/assets/lookup?code=${encodeURIComponent(text.trim())}`);
        stop();
        if (navigator.vibrate) navigator.vibrate(80);
        router.push(forReport ? `/bao-hong?asset=${a.id}` : `/tai-san/${a.id}`);
      } catch (e) {
        setMsg((e as Error).message);
        busyRef.current = false;
      } finally {
        setLooking(false);
      }
    },
    [forReport, router, stop],
  );

  async function start() {
    setMsg(null);
    busyRef.current = false;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      streamRef.current = stream;
      const v = videoRef.current!;
      v.srcObject = stream;
      await v.play();
      setCamOn(true);
      const detector = makeDetector();
      const loop = async () => {
        if (!streamRef.current) return;
        if (!busyRef.current && v.readyState >= 2 && v.videoWidth) {
          const text = await decodeFrom(v, v.videoWidth, v.videoHeight, canvasRef.current!, detector);
          if (text && streamRef.current) {
            await open(text);
          }
        }
        if (streamRef.current) setTimeout(loop, 250);
      };
      loop();
    } catch (e) {
      const name = (e as Error).name;
      setMsg(
        name === "NotAllowedError"
          ? "Chưa được phép dùng camera. Hãy cho phép camera trong cài đặt trình duyệt, hoặc dùng nút Chụp ảnh tem."
          : "Không mở được camera. Hãy dùng nút Chụp ảnh tem hoặc gõ mã trên tem.",
      );
      stop();
    }
  }

  async function fromPhoto(file: File) {
    setMsg(null);
    busyRef.current = false;
    try {
      const bmp = await createImageBitmap(file);
      const text = await decodeFrom(bmp, bmp.width, bmp.height, canvasRef.current!, makeDetector());
      bmp.close();
      if (!text) {
        setMsg("Không đọc được mã QR trong ảnh. Hãy chụp gần, rõ nét, đủ sáng và để tem nằm giữa khung.");
        return;
      }
      await open(text);
    } catch {
      setMsg("Không đọc được ảnh. Hãy chụp lại.");
    }
  }

  return (
    <div className="mx-auto max-w-lg">
      <PageHeader title="Quét mã QR" sub={forReport ? "Quét tem trên máy để báo hỏng đúng máy" : "Quét tem trên máy để mở hồ sơ, lịch sử và báo hỏng"} />
      <canvas ref={canvasRef} className="hidden" />

      <Card className="mb-3 overflow-hidden">
        <div className="relative aspect-square w-full bg-navy-900">
          <video ref={videoRef} className={camOn ? "h-full w-full object-cover" : "hidden"} playsInline muted />
          {camOn && <div className="pointer-events-none absolute inset-[15%] rounded-2xl border-4 border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />}
          {!camOn && (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-slate-200">
              <QrCode className="h-16 w-16 text-white/70" />
              {canCamera ? (
                <p className="text-sm">Bấm Bật camera rồi đưa tem QR vào giữa khung.</p>
              ) : (
                <p className="text-sm">
                  Trình duyệt chỉ cho dùng camera khi phần mềm chạy bằng https. Cách nhanh nhất: mở ứng dụng Camera của điện thoại và quét tem,
                  hoặc bấm Chụp ảnh tem bên dưới.
                </p>
              )}
            </div>
          )}
          {looking && <div className="absolute inset-0 flex items-center justify-center bg-black/40"><Spinner label="Đang tìm máy…" /></div>}
        </div>
        <div className="grid grid-cols-2 gap-2 p-3">
          {camOn ? (
            <Button variant="secondary" onClick={stop}><CameraOff className="h-4 w-4" /> Tắt camera</Button>
          ) : (
            <Button onClick={start} disabled={!canCamera}><Camera className="h-4 w-4" /> Bật camera</Button>
          )}
          <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
            <ImageUp className="h-4 w-4" /> Chụp ảnh tem
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) fromPhoto(f);
              }}
            />
          </label>
        </div>
      </Card>

      {msg && <div className="mb-3"><ErrorBox message={msg} /></div>}

      <Card className="p-3">
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (code.trim()) open(code);
          }}
        >
          <Field label="Hoặc gõ mã máy trên tem" className="flex-1">
            <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Ví dụ: MG-01" autoCapitalize="characters" />
          </Field>
          <Button type="submit" variant="secondary" loading={looking} disabled={!code.trim()}><Keyboard className="h-4 w-4" /> Mở</Button>
        </form>
      </Card>
    </div>
  );
}

export default function ScanPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <Scanner />
    </Suspense>
  );
}
