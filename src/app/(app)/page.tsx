"use client";
import Link from "next/link";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  Boxes, CheckCircle2, Wrench, AlertOctagon, PauseCircle, CalendarClock, CalendarX, Wallet, Hammer, ClipboardList,
} from "lucide-react";
import { useFetch } from "@/lib/client";
import { useAuth } from "@/components/auth-provider";
import { Card, CardHeader, Empty, ErrorBox, PageHeader, Spinner, StatCard, StatusBadge, Badge } from "@/components/ui";
import { DonutChart, HBarChart, MoneyBarChart, STATUS_COLORS } from "@/components/charts";
import { ASSET_STATUS, REPAIR_STATUS, SEVERITY } from "@/lib/labels";
import { date, dateTime, money, num } from "@/lib/format";

type Task = { id: number; code: string; dueDate: string; status: string; plan: { title: string }; asset: { id: number; code: string; name: string }; assignee: { fullName: string } | null };
type Dash = {
  today: string;
  stats: Record<string, number> & { budgetMonth: number | null; budgetYear: number | null };
  charts: {
    months: { label: string; preventive: number; corrective: number; other: number; total: number }[];
    compare: { label: string; thisYear: number; lastYear: number }[];
    failures: { code: string; name: string; count: number }[];
    byCategory: { name: string; total: number }[];
    statusRatio: { key: string; value: number }[];
  };
  alerts: {
    overdueTasks: Task[];
    dueSoonTasks: Task[];
    brokenAssets: { id: number; code: string; name: string; location: { name: string } | null; repairs: { id: number; code: string; status: string; detectedAt: string }[] }[];
    pendingRepairs: { id: number; code: string; status: string; severity: string; detectedAt: string; description: string; asset: { id: number; code: string; name: string }; technician: { fullName: string } | null }[];
    lowStock: { id: number; code: string; name: string; unit: string; qty: string; min: string }[];
  };
};

export default function DashboardPage() {
  const { can } = useAuth();
  const router = useRouter();
  const allowed = can("dashboard.view");
  useEffect(() => {
    if (!allowed) router.replace("/bao-hong");
  }, [allowed, router]);
  const { data, error, loading, reload } = useFetch<Dash>(allowed ? "/api/dashboard" : null);

  if (!allowed) return <Spinner />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (loading || !data) return <Spinner />;
  const s = data.stats;
  const y = new Date(data.today).getUTCFullYear();
  const overBudgetMonth = s.budgetMonth != null && s.costMonth > s.budgetMonth;
  const overBudgetYear = s.budgetYear != null && s.costYear > s.budgetYear;

  return (
    <div className="space-y-4">
      <PageHeader title="Tổng quan xưởng" sub={`Số liệu đến ngày ${date(data.today)}`} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <StatCard label="Tổng số tài sản" value={s.totalAssets} icon={<Boxes className="h-5 w-5" />} tone="navy" href="/tai-san" sub={s.disposed ? `+ ${s.disposed} đã thanh lý` : undefined} />
        <StatCard label="Đang hoạt động" value={s.active} icon={<CheckCircle2 className="h-5 w-5" />} tone="green" href="/tai-san?status=ACTIVE" />
        <StatCard label="Đang bảo trì" value={s.maintenance} icon={<Wrench className="h-5 w-5" />} tone="amber" href="/tai-san?status=MAINTENANCE" />
        <StatCard label="Đang hỏng" value={s.broken} icon={<AlertOctagon className="h-5 w-5" />} tone="red" href="/tai-san?status=BROKEN" />
        <StatCard label="Ngừng hoạt động" value={s.stopped} icon={<PauseCircle className="h-5 w-5" />} tone="slate" href="/tai-san?status=STOPPED" />
        <StatCard label="Bảo trì sắp đến hạn (7 ngày)" value={s.dueSoon} icon={<CalendarClock className="h-5 w-5" />} tone="blue" href="/viec-bao-tri?due=soon" />
        <StatCard label="Bảo trì quá hạn" value={s.overdue} icon={<CalendarX className="h-5 w-5" />} tone={s.overdue ? "red" : "slate"} href="/viec-bao-tri?due=overdue" />
        <StatCard
          label="Chi phí bảo trì tháng này"
          value={money(s.costMonth)}
          icon={<Wallet className="h-5 w-5" />}
          tone={overBudgetMonth ? "red" : "blue"}
          sub={s.budgetMonth != null ? `Ngân sách ${money(s.budgetMonth)}${overBudgetMonth ? " – VƯỢT" : ""}` : undefined}
          href="/chi-phi"
        />
        <StatCard label={`Chi phí sửa chữa năm ${y}`} value={money(s.repairCostYear)} icon={<Hammer className="h-5 w-5" />} tone="amber" href="/chi-phi" />
        <StatCard
          label={`Tổng chi phí năm ${y}`}
          value={money(s.costYear)}
          icon={<Wallet className="h-5 w-5" />}
          tone={overBudgetYear ? "red" : "slate"}
          sub={s.budgetYear != null ? `Ngân sách ${money(s.budgetYear)}${overBudgetYear ? " – VƯỢT" : ""}` : undefined}
          href="/chi-phi"
        />
      </div>

      {/* Khu cảnh báo */}
      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        <AlertCard title="Bảo trì quá hạn" tone="red" count={data.alerts.overdueTasks.length} empty="Không có việc quá hạn">
          {data.alerts.overdueTasks.map((t) => <TaskRow key={t.id} t={t} overdue />)}
        </AlertCard>
        <AlertCard title="Bảo trì sắp đến hạn" tone="amber" count={data.alerts.dueSoonTasks.length} empty="Không có việc sắp đến hạn">
          {data.alerts.dueSoonTasks.map((t) => <TaskRow key={t.id} t={t} />)}
        </AlertCard>
        <AlertCard title="Máy đang hỏng" tone="red" count={data.alerts.brokenAssets.length} empty="Không có máy hỏng">
          {data.alerts.brokenAssets.map((a) => (
            <Link key={a.id} href={a.repairs[0] ? `/sua-chua/${a.repairs[0].id}` : `/tai-san/${a.id}`} className="flex items-center justify-between gap-2 px-4 py-2 hover:bg-slate-50">
              <div className="min-w-0">
                <div className="truncate text-sm font-medium">{a.code} – {a.name}</div>
                <div className="text-xs text-slate-500">{a.location?.name ?? "—"}{a.repairs[0] && ` · hỏng từ ${dateTime(a.repairs[0].detectedAt)}`}</div>
              </div>
              {a.repairs[0] && <StatusBadge map={REPAIR_STATUS} value={a.repairs[0].status} />}
            </Link>
          ))}
        </AlertCard>
        <AlertCard title="Phiếu sửa chữa chưa xử lý xong" tone="amber" count={data.alerts.pendingRepairs.length} empty="Không có phiếu tồn">
          {data.alerts.pendingRepairs.map((r) => (
            <Link key={r.id} href={`/sua-chua/${r.id}`} className="flex items-center justify-between gap-2 px-4 py-2 hover:bg-slate-50">
              <div className="min-w-0">
                <div className="truncate text-sm font-medium">{r.code} · {r.asset.code}</div>
                <div className="truncate text-xs text-slate-500">{r.description}</div>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <StatusBadge map={REPAIR_STATUS} value={r.status} />
                <StatusBadge map={SEVERITY} value={r.severity} />
              </div>
            </Link>
          ))}
        </AlertCard>
        <AlertCard title="Vật tư sắp hết" tone="amber" count={data.alerts.lowStock.length} empty="Tồn kho đủ">
          {data.alerts.lowStock.map((p) => (
            <Link key={p.id} href={`/vat-tu/${p.id}`} className="flex items-center justify-between gap-2 px-4 py-2 hover:bg-slate-50">
              <div className="min-w-0">
                <div className="truncate text-sm font-medium">{p.name}</div>
                <div className="text-xs text-slate-500">{p.code}</div>
              </div>
              <div className="text-right text-xs">
                <div className={Number(p.qty) === 0 ? "font-bold text-red-600" : "font-semibold text-amber-700"}>Còn {num(p.qty)} {p.unit}</div>
                <div className="text-slate-500">Tối thiểu {num(p.min)}</div>
              </div>
            </Link>
          ))}
        </AlertCard>
        <Card>
          <CardHeader title="Tỷ lệ tình trạng thiết bị" />
          <div className="p-2">
            <DonutChart
              data={data.charts.statusRatio.filter((r) => r.value > 0).map((r) => ({
                name: ASSET_STATUS[r.key as keyof typeof ASSET_STATUS].label,
                value: r.value,
                color: STATUS_COLORS[r.key],
              }))}
            />
          </div>
        </Card>
      </div>

      {/* Biểu đồ */}
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader title="Chi phí bảo trì – sửa chữa 12 tháng gần nhất" sub="Đơn vị: đồng" />
          <div className="p-3">
            <MoneyBarChart
              data={data.charts.months}
              xKey="label"
              stacked
              series={[
                { key: "preventive", name: "Bảo trì định kỳ" },
                { key: "corrective", name: "Sửa chữa đột xuất" },
                { key: "other", name: "Khác" },
              ]}
            />
          </div>
        </Card>
        <Card>
          <CardHeader title={`So sánh chi phí theo tháng: ${y} và ${y - 1}`} />
          <div className="p-3">
            <MoneyBarChart data={data.charts.compare} xKey="label" series={[{ key: "lastYear", name: `Năm ${y - 1}`, color: "#94a3b8" }, { key: "thisYear", name: `Năm ${y}` }]} />
          </div>
        </Card>
        <Card>
          <CardHeader title="Số lần hỏng theo thiết bị (12 tháng)" sub="Thiết bị nhiều sự cố nhất ở trên cùng" />
          <div className="p-3">
            {data.charts.failures.length ? (
              <HBarChart data={data.charts.failures.map((f) => ({ ...f, label: f.code }))} labelKey="label" valueKey="count" valueName="Số lần hỏng" color="#f47230" />
            ) : (
              <Empty text="Chưa có sự cố" />
            )}
          </div>
        </Card>
        <Card>
          <CardHeader title={`Chi phí theo nhóm thiết bị năm ${y}`} />
          <div className="p-3">
            {data.charts.byCategory.length ? (
              <HBarChart data={data.charts.byCategory} labelKey="name" valueKey="total" valueName="Chi phí" isMoney />
            ) : (
              <Empty text="Chưa có chi phí" />
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}

function AlertCard({ title, tone, count, empty, children }: { title: string; tone: "red" | "amber"; count: number; empty: string; children: React.ReactNode }) {
  return (
    <Card className="flex flex-col">
      <CardHeader title={<span className="flex items-center gap-2">{title} <Badge color={count ? tone : "slate"}>{count}</Badge></span>} />
      <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto">{count ? children : <Empty text={empty} />}</div>
    </Card>
  );
}

function TaskRow({ t, overdue }: { t: Task; overdue?: boolean }) {
  const days = Math.round((new Date(t.dueDate).getTime() - Date.UTC(new Date().getFullYear(), new Date().getMonth(), new Date().getDate())) / 86400000);
  return (
    <Link href={`/viec-bao-tri/${t.id}`} className="flex items-center justify-between gap-2 px-4 py-2 hover:bg-slate-50">
      <div className="min-w-0">
        <div className="truncate text-sm font-medium">{t.asset.code} – {t.plan.title}</div>
        <div className="text-xs text-slate-500">
          <ClipboardList className="mr-1 inline h-3 w-3" />
          Hạn {date(t.dueDate)} · {t.assignee?.fullName ?? "Chưa giao"}
        </div>
      </div>
      <span className={overdue ? "shrink-0 text-xs font-bold text-red-600" : "shrink-0 text-xs font-semibold text-amber-700"}>
        {overdue ? `Trễ ${-days} ngày` : days === 0 ? "Hôm nay" : `Còn ${days} ngày`}
      </span>
    </Link>
  );
}

