"use client";
// Cứ 30 giây hỏi máy chủ có thông báo mới không. Có thì bật khung nhỏ trên màn hình kèm tiếng "ting",
// bấm "Xem" mở thẳng phiếu / việc. Thông báo đã có từ trước khi mở trang thì không bật lại.
import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { api } from "@/lib/client";

const POLL_MS = 30_000;
type Item = { id: number; title: string; message: string | null; link: string | null };

function ting() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const play = (freq: number, at: number) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + at);
      g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + at + 0.45);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + at);
      o.stop(ctx.currentTime + at + 0.5);
    };
    play(880, 0);
    play(1320, 0.15);
    setTimeout(() => void ctx.close(), 1200);
  } catch {
    // trình duyệt chặn âm thanh khi chưa bấm gì vào trang – bỏ qua
  }
}

export function NotificationWatcher({ onUnread }: { onUnread: (n: number) => void }) {
  const router = useRouter();
  const lastId = useRef<number | null>(null);
  const cb = useRef(onUnread);
  useEffect(() => {
    cb.current = onUnread;
  }, [onUnread]);

  useEffect(() => {
    let stop = false;
    const check = async () => {
      try {
        const r = await api<{ total: number; items: Item[] }>("/api/notifications?unread=1&pageSize=5");
        if (stop) return;
        cb.current(r.total);
        const maxId = r.items.reduce((m, i) => Math.max(m, i.id), 0);
        if (lastId.current === null) {
          lastId.current = maxId; // lần đầu: chỉ ghi nhớ, không bật lại thông báo cũ
          return;
        }
        const fresh = r.items.filter((i) => i.id > lastId.current!).reverse();
        lastId.current = Math.max(lastId.current, maxId);
        if (!fresh.length) return;
        ting();
        for (const n of fresh.slice(-3))
          toast.info(n.title, {
            description: n.message ?? undefined,
            duration: 15_000,
            action: n.link ? { label: "Xem", onClick: () => router.push(n.link!) } : undefined,
          });
      } catch {
        // mất mạng tạm thời – lần sau thử lại
      }
    };
    void check();
    const t = setInterval(() => {
      if (document.visibilityState === "visible") void check();
    }, POLL_MS);
    const onVisible = () => document.visibilityState === "visible" && void check();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stop = true;
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [router]);
  return null;
}
