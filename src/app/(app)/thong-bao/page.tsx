"use client";
import Link from "next/link";
import { useState } from "react";
import { CheckCheck } from "lucide-react";
import { toast } from "sonner";
import { api, useFetch } from "@/lib/client";
import { useAuth } from "@/components/auth-provider";
import { Button, Card, Empty, PageHeader, Pagination, Spinner, cn } from "@/components/ui";
import { dateTime } from "@/lib/format";
import { PushCard } from "@/components/push-setup";

type N = { id: number; type: string; title: string; message: string | null; link: string | null; isRead: boolean; createdAt: string };

export default function NotificationsPage() {
  const { refresh } = useAuth();
  const [page, setPage] = useState(1);
  const [unread, setUnread] = useState(false);
  const { data, loading, reload } = useFetch<{ total: number; page: number; pageSize: number; items: N[] }>(`/api/notifications?page=${page}&pageSize=30${unread ? "&unread=1" : ""}`);

  async function markAll() {
    try {
      await api("/api/notifications", { method: "PATCH", json: { all: true } });
      reload();
      refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  async function open(n: N) {
    if (!n.isRead) await api("/api/notifications", { method: "PATCH", json: { ids: [n.id] } }).catch(() => {});
    refresh();
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Thông báo"
        actions={
          <>
            <Button variant="secondary" onClick={() => { setUnread(!unread); setPage(1); }}>{unread ? "Xem tất cả" : "Chỉ chưa đọc"}</Button>
            <Button variant="secondary" onClick={markAll}><CheckCheck className="h-4 w-4" /> Đánh dấu đã đọc hết</Button>
          </>
        }
      />
      <PushCard />
      <Card>
        {loading && !data ? <Spinner /> : !data?.items.length ? <Empty text="Không có thông báo" /> : (
          <>
            <div className="divide-y divide-slate-100">
              {data.items.map((n) => (
                <Link key={n.id} href={n.link ?? "#"} onClick={() => open(n)} className={cn("block px-4 py-3 hover:bg-slate-50", !n.isRead && "bg-brand-50/60")}>
                  <div className="flex items-start justify-between gap-2">
                    <div className={cn("text-sm", !n.isRead ? "font-semibold text-navy-900" : "text-slate-700")}>{n.title}</div>
                    <div className="shrink-0 text-xs text-slate-400">{dateTime(n.createdAt)}</div>
                  </div>
                  {n.message && <div className="text-sm text-slate-500">{n.message}</div>}
                </Link>
              ))}
            </div>
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />
          </>
        )}
      </Card>
    </div>
  );
}
