"use client";
// Báo cáo – KPI: chỉ số bảo trì theo kỳ, nhóm máy, bộ phận; xuất Excel / PDF
import Link from "next/link";
import { useMemo, useState } from "react";
import { Activity, Clock, FileDown, FileSpreadsheet, Gauge, ShieldCheck, Wallet, Wrench } from "lucide-react";
import { toast } from "sonner";
import { download, qs, useFetch } from "@/lib/client";
import { useAuth } from "@/components/auth-provider";
import { useOptions } from "@/components/shared";
import { Badge, Button, Card, CardHeader, Empty, ErrorBox, Field, Input, PageHeader, Select, Spinner, StatCard, StatusBadge, Table, Tabs, Td, Th } from "@/components/ui";
import { DonutChart, HBarChart, MoneyBarChart, SERIES, STATUS_COLORS } from "@/components/charts";
import { ASSET_STATUS, COST_CATEGORY, COST_SOURCE, FAILURE_CAUSE, REPAIR_STATUS, TASK_STATUS, labelOf } from "@/lib/labels";
import { date, dateTime, money, num } from "@/lib/format";

type Kpi = { mtbf: number | null; mttr: number | null; availability: number; runHours: number };
type AssetRow = Kpi & { id: number; code: string; name: string; group: string; department: string | null; location: string | null; status: string; failures: number; downtimeHours: number; repairsDone: number; cost: number; preventive: number; corrective: number };
type Report = {
  filter: { from: string; to: string };
  basis: { days: number; hoursPerDay: number; assets: number };
  kpi: { mtbf: number | null; mttr: number | null; availability: number; pmCompliance: number | null; costPerAsset: number | null; failures: number; downtimeHours: number; repairsDone: number; totalCost: number };
  statusTotals: Record<string, number>;
  groupSummary: { id: number; name: string; total: number; ACTIVE: number; MAINTENANCE: number; BROKEN: number; STOPPED: number; DISPOSED: number; failures: number; downtimeHours: number; cost: number; pmCompliance: number | null }[];
  brokenAssets: { id: number; code: string; name: string; group: string; status: string; location: string | null }[];
  maintenance: {
    due: number; onTime: number; late: number; skipped: number; open: number;
    byGroup: { name: string; due: number; onTime: number; late: number; skipped: number; open: number; compliance: number | null }[];
    tasks: { id: number; code: string; dueDate: string; completedAt: string | null; status: string; result: string; title: string; asset: string; assetName: string; assignee: string | null }[];
  };
  overdue: { id: number; code: string; dueDate: string; title: string; asset: string; assetName: string; assignee: string | null; daysLate: number }[];
  repairs: { id: number; code: string; detectedAt: string; asset: string; assetName: string; status: string; cause: string | null; technician: string | null; finishedAt: string | null; downtimeHours: number; repairHours: number | null; cost: number }[];
  causes: { key: string; count: number; downtimeHours: number; cost: number }[];
  costs: { total: number; bySource: Record<string, number>; byType: { key: string; value: number }[]; months: { label: string; PREVENTIVE: number; CORRECTIVE: number; OTHER: number; total: number }[]; byGroup: { name: string; value: number }[] };
  materials: { code: string; name: string; unit: string; group: string; qty: number; value: number; uses: number }[];
  assets: AssetRow[];
};

type TabKey = "overview" | "assets" | "pm" | "repairs" | "materials";

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const pct = (v: number | null | undefined) => (v == null ? "—" : `${num(v * 100, 1)}%`);
const hrs = (v: number | null | undefined) => (v == null ? "—" : `${num(v, 1)} giờ`);
const causeLabel = (k: string) => (k === "UNKNOWN" ? "Chưa ghi nguyên nhân" : labelOf(FAILURE_CAUSE, k));

function presets() {
  const t = new Date();
  const y = t.getFullYear();
  const m = t.getMonth();
  const q = Math.floor(m / 3) * 3;
  return [
    { key: "month", label: "Tháng này", from: ymd(new Date(y, m, 1)), to: ymd(t) },
    { key: "lastMonth", label: "Tháng trước", from: ymd(new Date(y, m - 1, 1)), to: ymd(new Date(y, m, 0)) },
    { key: "quarter", label: "Quý này", from: ymd(new Date(y, q, 1)), to: ymd(t) },
    { key: "year", label: "Năm nay", from: ymd(new Date(y, 0, 1)), to: ymd(t) },
    { key: "lastYear", label: "Năm trước", from: ymd(new Date(y - 1, 0, 1)), to: ymd(new Date(y - 1, 11, 31)) },
  ];
}

export default function ReportsPage() {
  const { can } = useAuth();
  const opts = useOptions("categories,departments");
  const [p] = useState(presets);
  const [from, setFrom] = useState(p[3].from);
  const [to, setTo] = useState(p[3].to);
  const [categoryId, setCategoryId] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [tab, setTab] = useState<TabKey>("overview");
  const [busy, setBusy] = useState<"" | "xlsx" | "pdf">("");
  const query = qs({ from, to, categoryId, departmentId });
  const { data, error, reload, loading } = useFetch<Report>(from && to ? `/api/reports${query}` : null);

  async function exportFile(format: "xlsx" | "pdf") {
    setBusy(format);
    try {
      await download(`/api/reports/export${qs({ from, to, categoryId, departmentId, format })}`, `bao-cao-bao-tri.${format}`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  return (
    <div>
      <PageHeader
        title="Báo cáo – KPI"
        sub="Máy hỏng bao nhiêu lần, dừng bao lâu, bảo trì có đúng hạn không, tốn bao nhiêu tiền."
        actions={can("report.export") && (
          <>
            <Button variant="secondary" loading={busy === "xlsx"} onClick={() => exportFile("xlsx")}><FileSpreadsheet className="h-4 w-4" /> Xuất Excel</Button>
            <Button variant="secondary" loading={busy === "pdf"} onClick={() => exportFile("pdf")}><FileDown className="h-4 w-4" /> Xuất PDF</Button>
          </>
        )}
      />

      <Card className="no-print mb-4 p-3">
        <div className="mb-2 flex flex-wrap gap-1">
          {p.map((x) => (
            <Button key={x.key} size="sm" variant={from === x.from && to === x.to ? "primary" : "secondary"} onClick={() => { setFrom(x.from); setTo(x.to); }}>{x.label}</Button>
          ))}
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Từ ngày"><Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="Đến ngày"><Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></Field>
          <Field label="Nhóm máy">
            <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">Tất cả nhóm</option>
              {opts.categories?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
          <Field label="Bộ phận">
            <Select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
              <option value="">Tất cả bộ phận</option>
              {opts.departments?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </Select>
          </Field>
        </div>
      </Card>

      {error ? <ErrorBox message={error} onRetry={reload} /> : !data ? <Spinner /> : (
        <div className={loading ? "opacity-60 transition" : undefined}>
          <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
            <StatCard label="Chạy giữa 2 lần hỏng (MTBF)" value={hrs(data.kpi.mtbf)} icon={<Activity className="h-5 w-5" />} tone="blue" sub="Càng cao càng tốt" />
            <StatCard label="Thời gian sửa (MTTR)" value={hrs(data.kpi.mttr)} icon={<Wrench className="h-5 w-5" />} tone="amber" sub="Trung bình mỗi lần" />
            <StatCard label="Máy sẵn sàng" value={pct(data.kpi.availability)} icon={<Gauge className="h-5 w-5" />} tone={data.kpi.availability < 0.95 ? "red" : "green"} sub={`Dừng ${num(data.kpi.downtimeHours, 1)} giờ`} />
            <StatCard label="Bảo trì đúng hạn" value={pct(data.kpi.pmCompliance)} icon={<ShieldCheck className="h-5 w-5" />} tone={data.kpi.pmCompliance != null && data.kpi.pmCompliance < 0.8 ? "red" : "green"} sub={`${data.maintenance.onTime}/${data.maintenance.due} việc đến hạn`} />
            <StatCard label="Chi phí bình quân mỗi máy" value={data.kpi.costPerAsset != null ? money(data.kpi.costPerAsset) : "—"} icon={<Wallet className="h-5 w-5" />} tone="slate" sub={`Tổng ${money(data.kpi.totalCost)}`} />
          </div>
          <p className="mb-3 flex items-center gap-1 text-xs text-slate-500">
            <Clock className="h-3.5 w-3.5" /> {data.basis.assets} máy, {data.basis.days} ngày, tính {data.basis.hoursPerDay} giờ làm việc mỗi ngày (đổi được trong Cài đặt). {data.kpi.failures} lần hỏng, {data.kpi.repairsDone} lần sửa xong.
          </p>

          <Tabs<TabKey> value={tab} onChange={setTab} tabs={[
            { key: "overview", label: "Tổng quan" },
            { key: "assets", label: "Từng máy" },
            { key: "pm", label: `Bảo trì định kỳ${data.overdue.length ? ` (${data.overdue.length} quá hạn)` : ""}` },
            { key: "repairs", label: `Sửa chữa (${data.repairs.length})` },
            { key: "materials", label: "Vật tư đã dùng" },
          ]} />

          {tab === "overview" && <Overview r={data} />}
          {tab === "assets" && <Assets rows={data.assets} />}
          {tab === "pm" && <Maintenance r={data} />}
          {tab === "repairs" && <Repairs r={data} />}
          {tab === "materials" && <Materials r={data} />}
        </div>
      )}
    </div>
  );
}

function Overview({ r }: { r: Report }) {
  const statusData = Object.entries(r.statusTotals).filter(([, v]) => v > 0).map(([k, v]) => ({ name: labelOf(ASSET_STATUS, k), value: v, color: STATUS_COLORS[k] }));
  return (
    <>
      <div className="mb-4 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Chi phí theo tháng" />
          <div className="p-3">
            <MoneyBarChart data={r.costs.months} xKey="label" stacked series={[
              { key: "PREVENTIVE", name: COST_SOURCE.PREVENTIVE }, { key: "CORRECTIVE", name: COST_SOURCE.CORRECTIVE }, { key: "OTHER", name: COST_SOURCE.OTHER },
            ]} />
          </div>
        </Card>
        <Card>
          <CardHeader title="Tình trạng máy" />
          <div className="p-3">{statusData.length ? <DonutChart data={statusData} /> : <Empty />}</div>
        </Card>
      </div>
      <div className="mb-4 grid gap-4 xl:grid-cols-3">
        <Card>
          <CardHeader title="Nguyên nhân hỏng" sub="Số lần" />
          <div className="p-3">{r.causes.length ? <HBarChart data={r.causes.map((c) => ({ ...c, label: causeLabel(c.key) }))} labelKey="label" valueKey="count" valueName="Số lần" color={SERIES[1]} /> : <Empty text="Không có lần hỏng nào trong kỳ" />}</div>
        </Card>
        <Card>
          <CardHeader title="Chi phí theo loại" />
          <div className="p-3">{r.costs.byType.length ? <DonutChart money data={r.costs.byType.map((c, i) => ({ name: labelOf(COST_CATEGORY, c.key), value: c.value, color: SERIES[i % SERIES.length] }))} /> : <Empty />}</div>
        </Card>
        <Card>
          <CardHeader title="Máy đang hỏng hoặc ngừng" sub={`${r.brokenAssets.length} máy`} />
          {r.brokenAssets.length ? (
            <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto text-sm">
              {r.brokenAssets.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-2 px-3 py-2">
                  <Link href={`/tai-san/${a.id}`} className="min-w-0 truncate hover:text-brand-600"><b>{a.code}</b> {a.name}</Link>
                  <StatusBadge map={ASSET_STATUS} value={a.status} />
                </li>
              ))}
            </ul>
          ) : <Empty text="Không có máy nào đang hỏng" />}
        </Card>
      </div>
      <Card>
        <CardHeader title="Theo nhóm máy" />
        <Table>
          <thead><tr>
            <Th>Nhóm</Th><Th className="text-right">Tổng</Th><Th className="text-right">Đang chạy</Th><Th className="text-right">Hỏng</Th><Th className="text-right">Ngừng</Th>
            <Th className="text-right">Lần hỏng</Th><Th className="text-right">Giờ dừng</Th><Th className="text-right">Bảo trì đúng hạn</Th><Th className="text-right">Chi phí</Th>
          </tr></thead>
          <tbody>
            {r.groupSummary.map((g) => (
              <tr key={g.id}>
                <Td className="font-medium">{g.name}</Td><Td className="text-right">{g.total}</Td><Td className="text-right">{g.ACTIVE}</Td>
                <Td className={g.BROKEN ? "text-right font-semibold text-red-600" : "text-right"}>{g.BROKEN}</Td><Td className="text-right">{g.STOPPED}</Td>
                <Td className="text-right">{g.failures}</Td><Td className="text-right">{num(g.downtimeHours, 1)}</Td>
                <Td className={g.pmCompliance != null && g.pmCompliance < 0.8 ? "text-right text-red-600" : "text-right"}>{pct(g.pmCompliance)}</Td>
                <Td className="text-right">{money(g.cost)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </>
  );
}

function Assets({ rows }: { rows: AssetRow[] }) {
  const [sort, setSort] = useState("-failures");
  const [q, setQ] = useState("");
  const list = useMemo(() => {
    const key = sort.replace(/^-/, "") as keyof AssetRow;
    const dir = sort.startsWith("-") ? -1 : 1;
    const s = q.trim().toLowerCase();
    return rows
      .filter((a) => !s || `${a.code} ${a.name} ${a.group}`.toLowerCase().includes(s))
      .sort((a, b) => {
        const x = a[key] ?? -1;
        const y = b[key] ?? -1;
        return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "vi")) * dir;
      });
  }, [rows, sort, q]);
  const th = (label: string, key: string, right = true) => <Th className={right ? "text-right" : undefined} sortKey={key} sort={sort} onSort={setSort}>{label}</Th>;
  return (
    <Card>
      <div className="p-3"><Input placeholder="Tìm mã, tên máy, nhóm…" value={q} onChange={(e) => setQ(e.target.value)} className="sm:w-72" /></div>
      <Table>
        <thead><tr>
          {th("Máy", "code", false)}<Th>Nhóm</Th><Th>Tình trạng</Th>
          {th("Lần hỏng", "failures")}{th("Giờ dừng", "downtimeHours")}{th("MTBF", "mtbf")}{th("MTTR", "mttr")}{th("Sẵn sàng", "availability")}{th("Chi phí", "cost")}
        </tr></thead>
        <tbody>
          {list.map((a) => (
            <tr key={a.id}>
              <Td><Link href={`/tai-san/${a.id}`} className="hover:text-brand-600"><b>{a.code}</b> <span className="text-slate-600">{a.name}</span></Link></Td>
              <Td className="text-slate-600">{a.group}</Td>
              <Td><StatusBadge map={ASSET_STATUS} value={a.status} /></Td>
              <Td className="text-right">{a.failures}</Td>
              <Td className="text-right">{num(a.downtimeHours, 1)}</Td>
              <Td className="text-right">{a.mtbf == null ? "—" : num(a.mtbf, 0)}</Td>
              <Td className="text-right">{a.mttr == null ? "—" : num(a.mttr, 1)}</Td>
              <Td className={a.availability < 0.95 ? "text-right font-semibold text-red-600" : "text-right"}>{pct(a.availability)}</Td>
              <Td className="text-right">{money(a.cost)}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
      {!list.length && <Empty />}
      <p className="px-3 py-2 text-xs text-slate-500">MTBF và MTTR tính bằng giờ. Bấm tiêu đề cột để sắp xếp.</p>
    </Card>
  );
}

const PM_RESULT: Record<string, { label: string; color: string }> = {
  onTime: { label: "Đúng hạn", color: "green" }, late: { label: "Trễ hạn", color: "amber" }, skipped: { label: "Bỏ qua", color: "slate" }, open: { label: "Chưa làm", color: "red" },
};

function Maintenance({ r }: { r: Report }) {
  const m = r.maintenance;
  const [only, setOnly] = useState("");
  const tasks = only ? m.tasks.filter((t) => t.result === only) : m.tasks;
  return (
    <>
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Đúng hạn" value={m.onTime} tone="green" />
        <StatCard label="Trễ hạn" value={m.late} tone="amber" />
        <StatCard label="Bỏ qua" value={m.skipped} tone="slate" />
        <StatCard label="Đến hạn mà chưa làm" value={m.open} tone={m.open ? "red" : "slate"} />
      </div>
      {r.overdue.length > 0 && (
        <Card className="mb-4">
          <CardHeader title="Việc đang quá hạn" sub="Tính đến hôm nay" />
          <Table>
            <thead><tr><Th>Việc</Th><Th>Máy</Th><Th>Hạn</Th><Th className="text-right">Trễ</Th><Th>Người làm</Th></tr></thead>
            <tbody>
              {r.overdue.map((t) => (
                <tr key={t.id}>
                  <Td><Link href={`/viec-bao-tri/${t.id}`} className="hover:text-brand-600"><b>{t.code}</b> {t.title}</Link></Td>
                  <Td>{t.asset} – {t.assetName}</Td><Td>{date(t.dueDate)}</Td>
                  <Td className="text-right font-semibold text-red-600">{t.daysLate} ngày</Td><Td>{t.assignee ?? "—"}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}
      <div className="grid gap-4 xl:grid-cols-3">
        <Card>
          <CardHeader title="Theo nhóm máy" />
          <Table>
            <thead><tr><Th>Nhóm</Th><Th className="text-right">Đến hạn</Th><Th className="text-right">Đúng hạn</Th><Th className="text-right">Tỷ lệ</Th></tr></thead>
            <tbody>
              {m.byGroup.map((g) => (
                <tr key={g.name}><Td>{g.name}</Td><Td className="text-right">{g.due}</Td><Td className="text-right">{g.onTime}</Td>
                  <Td className={g.compliance != null && g.compliance < 0.8 ? "text-right text-red-600" : "text-right"}>{pct(g.compliance)}</Td></tr>
              ))}
            </tbody>
          </Table>
          {!m.byGroup.length && <Empty text="Không có việc nào đến hạn trong kỳ" />}
        </Card>
        <Card className="xl:col-span-2">
          <CardHeader title="Việc đến hạn trong kỳ" action={
            <Select value={only} onChange={(e) => setOnly(e.target.value)} className="w-36" aria-label="Lọc kết quả">
              <option value="">Tất cả</option>
              {Object.entries(PM_RESULT).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </Select>
          } />
          <Table className="max-h-[32rem] overflow-y-auto">
            <thead><tr><Th>Việc</Th><Th>Máy</Th><Th>Hạn</Th><Th>Làm xong</Th><Th>Kết quả</Th></tr></thead>
            <tbody>
              {tasks.slice(0, 300).map((t) => (
                <tr key={t.id}>
                  <Td><Link href={`/viec-bao-tri/${t.id}`} className="hover:text-brand-600"><b>{t.code}</b> {t.title}</Link></Td>
                  <Td>{t.asset}</Td><Td>{date(t.dueDate)}</Td><Td>{t.completedAt ? dateTime(t.completedAt) : labelOf(TASK_STATUS, t.status)}</Td>
                  <Td><StatusBadge map={PM_RESULT} value={t.result} /></Td>
                </tr>
              ))}
            </tbody>
          </Table>
          {tasks.length > 300 && <p className="px-3 py-2 text-xs text-slate-500">Đang hiện 300/{tasks.length} việc. Xuất Excel để xem đủ.</p>}
          {!tasks.length && <Empty />}
        </Card>
      </div>
    </>
  );
}

function Repairs({ r }: { r: Report }) {
  return (
    <div className="grid gap-4 xl:grid-cols-3">
      <Card>
        <CardHeader title="Nguyên nhân hỏng" />
        <Table>
          <thead><tr><Th>Nguyên nhân</Th><Th className="text-right">Lần</Th><Th className="text-right">Giờ dừng</Th><Th className="text-right">Chi phí</Th></tr></thead>
          <tbody>
            {r.causes.map((c) => (
              <tr key={c.key}><Td>{causeLabel(c.key)}</Td><Td className="text-right">{c.count}</Td><Td className="text-right">{num(c.downtimeHours, 1)}</Td><Td className="text-right">{money(c.cost)}</Td></tr>
            ))}
          </tbody>
        </Table>
        {!r.causes.length && <Empty text="Không có lần hỏng nào trong kỳ" />}
      </Card>
      <Card className="xl:col-span-2">
        <CardHeader title="Các lần sửa chữa" sub="Giờ dừng tính theo giờ làm việc trong kỳ" />
        <Table className="max-h-[36rem] overflow-y-auto">
          <thead><tr><Th>Phiếu</Th><Th>Máy</Th><Th>Phát hiện</Th><Th>Nguyên nhân</Th><Th className="text-right">Giờ dừng</Th><Th className="text-right">Chi phí</Th><Th>Trạng thái</Th></tr></thead>
          <tbody>
            {r.repairs.map((x) => (
              <tr key={x.id}>
                <Td><Link href={`/sua-chua/${x.id}`} className="font-medium hover:text-brand-600">{x.code}</Link></Td>
                <Td>{x.asset} <span className="text-slate-500">{x.assetName}</span></Td>
                <Td>{dateTime(x.detectedAt)}</Td>
                <Td>{x.cause ? labelOf(FAILURE_CAUSE, x.cause) : "—"}</Td>
                <Td className="text-right">{num(x.downtimeHours, 1)}</Td>
                <Td className="text-right">{money(x.cost)}</Td>
                <Td><StatusBadge map={REPAIR_STATUS} value={x.status} /></Td>
              </tr>
            ))}
          </tbody>
        </Table>
        {!r.repairs.length && <Empty text="Không có lần sửa chữa nào trong kỳ" />}
      </Card>
    </div>
  );
}

function Materials({ r }: { r: Report }) {
  const total = r.materials.reduce((s, m) => s + m.value, 0);
  return (
    <Card>
      <CardHeader title="Vật tư đã dùng trong kỳ" sub={`Tổng ${money(total)}`} />
      <Table>
        <thead><tr><Th>Vật tư</Th><Th>Nhóm</Th><Th className="text-right">Số lượng</Th><Th className="text-right">Số lần</Th><Th className="text-right">Thành tiền</Th></tr></thead>
        <tbody>
          {r.materials.map((m) => (
            <tr key={m.code}>
              <Td><b>{m.code}</b> {m.name}</Td><Td>{m.group ? <Badge>{m.group}</Badge> : "—"}</Td>
              <Td className="text-right">{num(m.qty, 2)} {m.unit}</Td><Td className="text-right">{m.uses}</Td><Td className="text-right">{money(m.value)}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
      {!r.materials.length && <Empty text="Không dùng vật tư nào trong kỳ" />}
    </Card>
  );
}
