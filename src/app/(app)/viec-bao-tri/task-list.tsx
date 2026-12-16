"use client";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ChevronRight, MapPin, Search, User } from "lucide-react";
import { qs, useFetch } from "@/lib/client";
import { useAuth } from "@/components/auth-provider";
import { Badge, Button, Card, Empty, ErrorBox, Input, PageHeader, Pagination, Spinner, StatusBadge, Tabs } from "@/components/ui";
import { TASK_STATUS, type FrequencyKey } from "@/lib/labels";
import { date, dateTime } from "@/lib/format";
import { cycleText } from "@/lib/schedule";

type Row = {
  id: number; code: string; dueDate: string; status: string; completedAt: string | null;
  asset: { id: number; code: string; name: string; location: { name: string } | null };
  plan: { id: number; title: string; frequencyType: FrequencyKey; intervalValue: number; estimatedMinutes: number | null };
  assignee: { fullName: string } | null; record: { result: string | null } | null;
};
type View = "open" | "overdue" | "soon" | "mine" | "done";
const VIEWS: { key: View; label: string }[] = [
  { key: "open", label: "Cần làm" },
  { key: "overdue", label: "Quá hạn" },
  { key: "soon", label: "7 ngày tới" },
  { key: "mine", label: "Việc của tôi" },
  { key: "done", label: "Đã xong" },
];

export default function TaskList() {
  const sp = useSearchParams();
  const router = useRouter();
  const { me } = useAuth();
  const initView = (sp.get("due") === "overdue" ? "overdue" : sp.get("due") === "soon" ? "soon" : (sp.get("view") as View)) || (me.roleCode === "TECHNICIAN" ? "mine" : "open");
  const [view, setView] = useState<View>(initView);
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  useEffect(() => {
    router.replace(`/viec-bao-tri${qs({ view: view !== "open" ? view : undefined })}`, { scroll: false });
  }, [view, router]);
  const params = {
    open: { status: "open" }, overdue: { due: "overdue" }, soon: { due: "soon" }, mine: { status: "open", mine: 1 }, done: { status: "COMPLETED" },
  }[view];
  const { data, error, loading, reload } = useFetch<{ total: number; page: number; pageSize: number; today: string; items: Row[] }>(
    `/api/tasks${qs({ ...params, q: query, page, pageSize: 20 })}`,
  );
  const today = data ? new Date(data.today).getTime() : 0;

  return (
    <div>
      <PageHeader title="Việc bảo trì" sub="Các lần bảo trì cần làm theo kế hoạch. Bấm vào một việc để làm theo danh sách kiểm tra." />
      <Tabs tabs={VIEWS} value={view} onChange={(v) => { setView(v); setPage(1); }} />
      <form className="mb-3 flex max-w-md gap-2" onSubmit={(e) => { e.preventDefault(); setQuery(q.trim()); setPage(1); }}>
        <Input placeholder="Tìm mã việc, mã máy, nội dung…" value={q} onChange={(e) => setQ(e.target.value)} />
        <Button type="submit" variant="secondary" aria-label="Tìm"><Search className="h-4 w-4" /></Button>
      </form>
      {error ? <ErrorBox message={error} onRetry={reload} /> : loading && !data ? <Spinner /> : !data?.items.length ? (
        <Card><Empty text={view === "overdue" ? "Không có việc quá hạn 👍" : "Không có việc nào"} /></Card>
      ) : (
        <Card>
          <ul className="divide-y divide-slate-100">
            {data.items.map((t) => {
              const days = Math.round((new Date(t.dueDate).getTime() - today) / 86400000);
              const open = t.status === "PENDING" || t.status === "IN_PROGRESS";
              return (
                <li key={t.id}>
                  <Link href={`/viec-bao-tri/${t.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50">
                    <div className={`h-12 w-1.5 shrink-0 rounded-full ${!open ? "bg-emerald-500" : days < 0 ? "bg-red-500" : days <= 3 ? "bg-amber-400" : "bg-blue-400"}`} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-navy-900">{t.asset.code}</span>
                        <span className="truncate text-slate-600">{t.asset.name}</span>
                        <StatusBadge map={TASK_STATUS} value={t.status} />
                        {open && days < 0 && <Badge color="red">Quá hạn {-days} ngày</Badge>}
                        {open && days === 0 && <Badge color="amber">Hôm nay</Badge>}
                        {t.record?.result === "NEEDS_REPAIR" && <Badge color="red">Cần sửa chữa</Badge>}
                      </div>
                      <div className="truncate text-sm text-slate-700">{t.plan.title}</div>
                      <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-slate-500">
                        <span>{t.code}</span>
                        <span>{cycleText(t.plan.frequencyType, t.plan.intervalValue)}</span>
                        <span>{open ? `Hạn ${date(t.dueDate)}` : `Xong ${dateTime(t.completedAt)}`}</span>
                        {t.asset.location && <span className="inline-flex items-center gap-0.5"><MapPin className="h-3 w-3" />{t.asset.location.name}</span>}
                        {t.assignee && <span className="inline-flex items-center gap-0.5"><User className="h-3 w-3" />{t.assignee.fullName}</span>}
                      </div>
                    </div>
                    <ChevronRight className="h-5 w-5 shrink-0 text-slate-300" />
                  </Link>
                </li>
              );
            })}
          </ul>
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />
        </Card>
      )}
    </div>
  );
}
