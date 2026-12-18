"use client";
// Bật thông báo đẩy: báo hỏng, lịch bảo trì… hiện ra màn hình điện thoại kể cả khi không mở phần mềm.
// iPhone: phải "Thêm vào MH chính" rồi mở phần mềm từ biểu tượng đó mới bật được (giới hạn của Apple).
import { useCallback, useEffect, useState } from "react";
import { BellRing, Share, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/client";
import { Button, Card } from "@/components/ui";

type State = "loading" | "unsupported" | "ios-install" | "off" | "denied" | "on";

const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;

function keyBytes(b64: string) {
  const s = atob((b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

async function registration() {
  return navigator.serviceWorker.register("/sw.js", { scope: "/" });
}

async function saveSubscription(sub: PushSubscription) {
  await api("/api/push", { method: "POST", json: sub.toJSON() });
}

function usePush() {
  const [state, setState] = useState<State>("loading");

  const check = useCallback(async () => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
      setState(isIos() && !isStandalone() ? "ios-install" : "unsupported");
      return;
    }
    if (Notification.permission === "denied") return setState("denied");
    try {
      const reg = await registration();
      const sub = await reg.pushManager.getSubscription();
      if (sub && Notification.permission === "granted") {
        await saveSubscription(sub).catch(() => {}); // gắn thiết bị với người đang đăng nhập
        setState("on");
      } else setState("off");
    } catch {
      setState("unsupported");
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => void check(), 0); // chạy sau khi trang hiện xong
    return () => clearTimeout(t);
  }, [check]);

  const enable = useCallback(async () => {
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setState(perm === "denied" ? "denied" : "off");
        if (perm === "denied") toast.error("Bạn đã chặn thông báo. Mở cài đặt trình duyệt để cho phép lại.");
        return;
      }
      const { publicKey } = await api<{ publicKey: string }>("/api/push");
      const reg = await registration();
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }));
      await saveSubscription(sub);
      setState("on");
      toast.success("Đã bật thông báo trên thiết bị này");
      await api("/api/push/test", { method: "POST" }).catch(() => {});
    } catch (e) {
      toast.error("Chưa bật được: " + (e as Error).message);
    }
  }, []);

  const disable = useCallback(async () => {
    try {
      const reg = await registration();
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await api("/api/push", { method: "DELETE", json: { endpoint: sub.endpoint } }).catch(() => {});
        await sub.unsubscribe();
      }
      setState("off");
      toast.success("Đã tắt thông báo trên thiết bị này");
    } catch (e) {
      toast.error((e as Error).message);
    }
  }, []);

  const test = useCallback(async () => {
    try {
      await api("/api/push/test", { method: "POST" });
      toast.success("Đã gửi. Thông báo sẽ hiện sau vài giây.");
    } catch (e) {
      toast.error((e as Error).message);
    }
  }, []);

  return { state, enable, disable, test };
}

function IosGuide() {
  return (
    <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-sm text-slate-600">
      <li>Mở phần mềm bằng <b>Safari</b>, bấm nút Chia sẻ <Share className="inline h-4 w-4" /> ở dưới màn hình.</li>
      <li>Chọn <b>Thêm vào MH chính</b> → Thêm.</li>
      <li>Mở phần mềm từ biểu tượng <b>559</b> mới trên màn hình chính, vào lại đây bấm <b>Bật thông báo</b>.</li>
    </ol>
  );
}

/** Khung đầy đủ ở trang Thông báo: bật / tắt / gửi thử */
export function PushCard() {
  const { state, enable, disable, test } = usePush();
  if (state === "loading") return null;
  return (
    <Card className="mb-3 p-4">
      <div className="flex flex-wrap items-start gap-3">
        <BellRing className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" />
        <div className="min-w-0 flex-1">
          <div className="font-semibold text-navy-900">Thông báo trên điện thoại / máy tính này</div>
          {state === "on" && <p className="text-sm text-slate-600">Đang bật. Có phiếu hỏng, việc đến hạn… điện thoại sẽ báo kể cả khi không mở phần mềm.</p>}
          {state === "off" && <p className="text-sm text-slate-600">Chưa bật. Bật để nhận báo ngay trên màn hình, không cần mở phần mềm.</p>}
          {state === "denied" && <p className="text-sm text-red-600">Thiết bị đang chặn thông báo của phần mềm. Vào Cài đặt của trình duyệt (hoặc Cài đặt điện thoại → Thông báo) cho phép lại, rồi tải lại trang.</p>}
          {state === "ios-install" && (<><p className="text-sm text-slate-600">Trên iPhone, cần thêm phần mềm ra màn hình chính trước:</p><IosGuide /></>)}
          {state === "unsupported" && <p className="text-sm text-slate-600">Trình duyệt này chưa hỗ trợ. Trên Android hãy dùng Chrome; trên iPhone cần iOS 16.4 trở lên.</p>}
        </div>
        <div className="flex gap-2">
          {state === "off" && <Button onClick={enable}>Bật thông báo</Button>}
          {state === "on" && (<><Button variant="secondary" onClick={test}>Gửi thử</Button><Button variant="secondary" onClick={disable}>Tắt</Button></>)}
        </div>
      </div>
    </Card>
  );
}

const HIDE_KEY = "push-banner-hidden";

/** Dải nhắc nhỏ trên đầu trang khi thiết bị chưa bật (ẩn được) */
export function PushBanner() {
  const { state, enable } = usePush();
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setHidden(localStorage.getItem(HIDE_KEY) === "1"), 0);
    return () => clearTimeout(t);
  }, []);
  if (hidden || (state !== "off" && state !== "ios-install")) return null;
  const hide = () => {
    localStorage.setItem(HIDE_KEY, "1");
    setHidden(true);
  };
  return (
    <div className="no-print mb-3 flex items-start gap-3 rounded-xl border border-brand-100 bg-brand-50 px-3 py-2.5">
      <BellRing className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" />
      <div className="min-w-0 flex-1 text-sm">
        <div className="font-medium text-navy-900">Nhận thông báo ngay trên điện thoại, không cần mở phần mềm</div>
        {state === "ios-install" && <IosGuide />}
      </div>
      {state === "off" && <Button size="sm" onClick={enable}>Bật</Button>}
      <button className="rounded p-1 text-slate-400 hover:bg-white" onClick={hide} aria-label="Ẩn"><X className="h-4 w-4" /></button>
    </div>
  );
}
