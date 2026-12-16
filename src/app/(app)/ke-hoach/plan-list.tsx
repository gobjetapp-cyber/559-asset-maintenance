"use client";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Plus, Search } from "lucide-react";
import { qs, useFetch } from "@/lib/client";
import { useAuth } from "@/components/auth-provider";
import { useOptions } from "@/components/shared";
import { Badge, Button, Card, Empty, ErrorBox, Input, PageHeader, Pagination, Select, Spinner, StatusBadge, Table, Td, Th } from "@/components/ui";
import { FREQUENCY, PLAN_STATUS, type FrequencyKey } from "@/lib/labels";
import { date, num } from "@/lib/format";
import { cycleText } from "@/lib/schedule";

type Row = {
  id: number; code: string; title: string; status: string; frequencyType: FrequencyKey; intervalValue: number;
  nextDueDate: string | null; nextDueMeter: string | null; lastDoneAt: string | null; remindDaysBefore: number;
  asset: { id: number; code: string; name: string; status: string }; assignee: { fullName: string } | null; _count: { checklist: number };
};

export function dueBadge(nextDueDate: string | null, remind = 3) {
  if (!nextDueDate) return null;
  const today = new Date(new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }) + "T00:00:00Z").getTime();
  const d = new Date(nextDueDate).getTime();
  const days = Math.round((d - today) / 86400000);
  if (days < 0) return <Badge color="red">Quá hạn {-days} ngày</Badge>;
  if (days === 0) return <Badge color="amber">Hôm nay</Badge>;
  if (days <= remind) return <Badge color="amber">Còn {days} ngày</Badge>;
  return null;
}

export default function PlanList() {
  const sp = useSearchParams();
  const router = useRouter();
  const { can } = useAuth();
  const opts = useOptions("categories");
  const [q, setQ] = useState(sp.get("q") ?? "");
  const [f, setF] = useState({
    q: sp.get("q") ?? "", status: sp.get("status") ?? "", frequencyType: sp.get("frequencyType") ?? "",
    categoryId: sp.get("categoryId") ?? "", assetId: sp.get("assetId") ?? "", page: Number(sp.get("page") ?? 1),
  });
  useEffect(() => {
    router.replace(`/ke-hoach${qs({ ...f, page: f.page > 1 ? f.page : undefined })}`, { scroll: false });
  }, [f, router]);
  const { data, error, loading, reload } = useFetch<{ total: number; page: number; pageSize: number; items: Row[] }>(`/api/plans${qs({ ...f, pageSize: 20 })}`);
  const set = (k: keyof typeof f, v: string | number) => setF((x) => ({ ...x, [k]: v, page: k === "page" ? Number(v) : 1 }));

  return (
    <div>
      <PageHeader
        title="Kế hoạch bảo trì"
        sub="Lịch bảo trì định kỳ của từng thiết bị: theo ngày, tuần, tháng, quý, năm hoặc theo giờ chạy / số mẻ"
        actions={
          <>
            <Link href="/viec-bao-tri"><Button variant="secondary">Việc cần làm</Button></Link>
            <Link href="/lich"><Button variant="secondary">Xem lịch</Button></Link>
            {can("plan.create") && (
              <Link href="/ke-hoach/moi"><Button><Plus className="h-4 w-4" /> Lập kế hoạch</Button></Link>
            )}
          </>
        }
      />
      <Card className="mb-4 p-3">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          <form className="flex gap-2 lg:col-span-2" onSubmit={(e) => { e.preventDefault(); set("q", q.trim()); }}>
            <Input placeholder="Tìm mã kế hoạch, nội dung, mã máy…" value={q} onChange={(e) => setQ(e.target.value)} />
            <Button type="submit" variant="secondary" aria-label="Tìm"><Search className="h-4 w-4" /></Button>
          </form>
          <Select value={f.status} onChange={(e) => set("status", e.target.value)}>
            <option value="">Mọi trạng thái</option>
            {Object.entries(PLAN_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </Select>
          <Select value={f.frequencyType} onChange={(e) => set("frequencyType", e.target.value)}>
            <option value="">Mọi chu kỳ</option>
            {Object.entries(FREQUENCY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </Select>
          <Select value={f.categoryId} onChange={(e) => set("categoryId", e.target.value)}>
            <option value="">Mọi nhóm thiết bị</option>
            {opts.categories?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </div>
        {f.assetId && (
          <div className="mt-2 text-sm text-slate-600">
            Đang lọc theo 1 thiết bị · <button className="text-brand-700 underline" onClick={() => set("assetId", "")}>Bỏ lọc</button>
          </div>
        )}
      </Card>
      <Card>
        {error ? <div className="p-4"><ErrorBox message={error} onRetry={reload} /></div> : loading && !data ? <Spinner /> : !data?.items.length ? (
          <Empty text="Chưa có kế hoạch nào phù hợp" />
        ) : (
          <>
            <Table>
              <thead>
                <tr><Th>Mã</Th><Th>Thiết bị</Th><Th>Nội dung bảo trì</Th><Th>Chu kỳ</Th><Th>Lần tới</Th><Th>Lần gần nhất</Th><Th>Phụ trách</Th><Th>Trạng thái</Th></tr>
              </thead>
              <tbody>
                {data.items.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <Td><Link className="font-medium text-brand-700 hover:underline" href={`/ke-hoach/${p.id}`}>{p.code}</Link></Td>
                    <Td><Link href={`/tai-san/${p.asset.id}`} className="hover:underline"><b>{p.asset.code}</b> <span className="text-slate-500">{p.asset.name}</span></Link></Td>
                    <Td><Link href={`/ke-hoach/${p.id}`} className="hover:underline">{p.title}</Link><div className="text-xs text-slate-400">{p._count.checklist} mục kiểm tra</div></Td>
                    <Td className="whitespace-nowrap">{cycleText(p.frequencyType, p.intervalValue)}</Td>
                    <Td className="whitespace-nowrap">
                      {p.frequencyType === "RUNNING_HOURS" || p.frequencyType === "CYCLES"
                        ? <>{p.nextDueMeter ? `Mốc ${num(p.nextDueMeter, 0)} ${FREQUENCY[p.frequencyType].unit}` : "—"}<div className="text-xs text-slate-400">ước tính {date(p.nextDueDate)}</div></>
                        : date(p.nextDueDate)}
                      {p.status === "APPROVED" && <div>{dueBadge(p.nextDueDate, p.remindDaysBefore)}</div>}
                    </Td>
                    <Td className="whitespace-nowrap">{date(p.lastDoneAt)}</Td>
                    <Td>{p.assignee?.fullName ?? "—"}</Td>
                    <Td><StatusBadge map={PLAN_STATUS} value={p.status} /></Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={(p) => set("page", p)} />
          </>
        )}
      </Card>
    </div>
  );
}
