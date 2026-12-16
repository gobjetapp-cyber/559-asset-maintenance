"use client";
// Phân hệ Chi phí: tổng quan theo năm, danh sách khoản chi, ngân sách tháng/năm
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AlertTriangle, FileSpreadsheet, Pencil, Plus, Search, Trash2, TrendingUp, Wallet } from "lucide-react";
import { toast } from "sonner";
import { api, ApiError, download, qs, useFetch } from "@/lib/client";
import { useAuth } from "@/components/auth-provider";
import { useOptions } from "@/components/shared";
import {
  Badge, Button, Card, CardHeader, Dialog, Empty, ErrorBox, Field, Input, PageHeader, Pagination, Select, Spinner, StatCard, Table, Tabs, Td, Th,
} from "@/components/ui";
import { HBarChart, MoneyBarChart, DonutChart, SERIES } from "@/components/charts";
import { COST_CATEGORY, COST_SOURCE, labelOf } from "@/lib/labels";
import { date, money, toDateInput } from "@/lib/format";

type TabKey = "overview" | "list" | "budget";

export default function CostsPage() {
  const sp = useSearchParams();
  const initial = (sp.get("tab") as TabKey) || "overview";
  const [tab, setTab] = useState<TabKey>(["overview", "list", "budget"].includes(initial) ? initial : "overview");
  return (
    <div>
      <PageHeader title="Chi phí – ngân sách" sub="Chi phí bảo trì, sửa chữa, vật tư, nhân công, thuê ngoài. Theo dõi so với ngân sách." />
      <Tabs<TabKey>
        value={tab}
        onChange={setTab}
        tabs={[
          { key: "overview", label: "Tổng quan" },
          { key: "list", label: "Các khoản chi" },
          { key: "budget", label: "Ngân sách" },
        ]}
      />
      {tab === "overview" && <Overview />}
      {tab === "list" && <CostList />}
      {tab === "budget" && <Budgets />}
    </div>
  );
}

// ───── Tổng quan ─────
type Stats = {
  year: number;
  months: { month: number; PREVENTIVE: number; CORRECTIVE: number; OTHER: number; total: number; previous: number; budget: number | null }[];
  total: number; previousTotal: number; budget: number | null; forecast: number | null;
  bySource: Record<string, number>;
  byCategory: { key: string; value: number }[];
  byGroup: { id: number | null; name: string; value: number }[];
  top: { id: number; code: string; name: string; value: number; repairs: number; corrective: number }[];
};

const thisYear = new Date().getFullYear();
const YEARS = Array.from({ length: 6 }, (_, i) => thisYear + 1 - i);

function Overview() {
  const opts = useOptions("categories");
  const [year, setYear] = useState(thisYear);
  const [categoryId, setCategoryId] = useState("");
  const { data, error, reload } = useFetch<Stats>(`/api/costs/stats${qs({ year, categoryId })}`);

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  const pct = data?.budget ? Math.round((data.total / data.budget) * 100) : null;
  const over = data?.budget != null && data.total > data.budget;
  const forecastOver = data?.budget != null && data.forecast != null && data.forecast > data.budget;
  const monthsOver = data?.months.filter((m) => m.budget != null && m.total > m.budget) ?? [];
  const chartMonths = data?.months.map((m) => ({ ...m, label: `T${m.month}` })) ?? [];

  return (
    <div>
      <Card className="mb-4 p-3">
        <div className="flex flex-wrap gap-2">
          <Select className="w-32" value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="Năm">
            {YEARS.map((y) => <option key={y} value={y}>Năm {y}</option>)}
          </Select>
          <Select className="w-full sm:w-64" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} aria-label="Nhóm thiết bị">
            <option value="">Toàn xưởng</option>
            {opts.categories?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </div>
      </Card>
      {!data ? <Spinner /> : (
        <>
          {(over || forecastOver || monthsOver.length > 0) && (
            <div className="mb-3 space-y-1 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              {over && <div className="flex items-center gap-2"><AlertTriangle className="h-4 w-4" /> Đã chi {money(data.total)}, vượt ngân sách năm {money(data.budget)}.</div>}
              {!over && forecastOver && <div className="flex items-center gap-2"><TrendingUp className="h-4 w-4" /> Theo tốc độ chi hiện tại, cả năm ước khoảng {money(data.forecast)}, sẽ vượt ngân sách {money(data.budget)}.</div>}
              {monthsOver.length > 0 && <div className="flex items-center gap-2"><AlertTriangle className="h-4 w-4" /> Vượt ngân sách tháng: {monthsOver.map((m) => `T${m.month}`).join(", ")}.</div>}
            </div>
          )}
          <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label={`Tổng chi năm ${data.year}`} value={money(data.total)} icon={<Wallet className="h-5 w-5" />} tone="blue" />
            <StatCard label="Ngân sách năm" value={data.budget != null ? money(data.budget) : "Chưa đặt"} tone={over ? "red" : "green"} sub={pct != null ? `Đã dùng ${pct}%` : undefined} />
            <StatCard label="Ước tính cả năm" value={data.forecast != null ? money(data.forecast) : "—"} tone={forecastOver ? "red" : "slate"} />
            <StatCard
              label={`So với năm ${data.year - 1}`}
              value={money(data.previousTotal)}
              tone="slate"
              sub={data.previousTotal ? `${data.total >= data.previousTotal ? "+" : ""}${Math.round(((data.total - data.previousTotal) / data.previousTotal) * 100)}% so với năm trước` : undefined}
            />
          </div>
          <div className="mb-4 grid gap-4 xl:grid-cols-3">
            <Card className="xl:col-span-2">
              <CardHeader title="Chi phí theo tháng" sub="Cột: chi phí theo nguồn. So sánh năm trước và ngân sách ở bảng bên dưới." />
              <div className="p-3">
                <MoneyBarChart data={chartMonths} xKey="label" stacked series={[
                  { key: "PREVENTIVE", name: COST_SOURCE.PREVENTIVE }, { key: "CORRECTIVE", name: COST_SOURCE.CORRECTIVE }, { key: "OTHER", name: COST_SOURCE.OTHER },
                ]} />
              </div>
            </Card>
            <Card>
              <CardHeader title="Cơ cấu theo loại chi" />
              <div className="p-3">
                {data.byCategory.length ? (
                  <DonutChart data={data.byCategory.map((c, i) => ({ name: labelOf(COST_CATEGORY, c.key), value: c.value, color: SERIES[i % SERIES.length] }))} money />
                ) : <Empty />}
              </div>
            </Card>
          </div>
          <div className="mb-4 grid gap-4 xl:grid-cols-2">
            <Card>
              <CardHeader title="So sánh giữa các tháng" />
              <Table>
                <thead><tr><Th>Tháng</Th><Th className="text-right">Năm {data.year}</Th><Th className="text-right">Năm {data.year - 1}</Th><Th className="text-right">Ngân sách</Th><Th /></tr></thead>
                <tbody>
                  {data.months.map((m) => {
                    const o = m.budget != null && m.total > m.budget;
                    return (
                      <tr key={m.month} className={o ? "bg-red-50/50" : undefined}>
                        <Td>Tháng {m.month}</Td>
                        <Td className="text-right font-medium">{money(m.total)}</Td>
                        <Td className="text-right text-slate-500">{money(m.previous)}</Td>
                        <Td className="text-right">{m.budget != null ? money(m.budget) : "—"}</Td>
                        <Td>{o && <Badge color="red">Vượt</Badge>}</Td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            </Card>
            <div className="space-y-4">
              <Card>
                <CardHeader title="Chi phí theo nhóm thiết bị" />
                <div className="p-3">{data.byGroup.length ? <HBarChart data={data.byGroup.slice(0, 12)} labelKey="name" valueKey="value" valueName="Chi phí" isMoney /> : <Empty />}</div>
              </Card>
              <Card>
                <CardHeader title="Top 10 máy chi phí cao" />
                {data.top.length === 0 ? <Empty /> : (
                  <Table>
                    <thead><tr><Th>Máy</Th><Th className="text-right">Tổng chi</Th><Th className="text-right">Sửa chữa</Th><Th className="text-right">Số phiếu</Th></tr></thead>
                    <tbody>
                      {data.top.map((t) => (
                        <tr key={t.id} className="hover:bg-slate-50">
                          <Td><Link className="font-medium text-brand-700 hover:underline" href={`/tai-san/${t.id}`}>{t.code}</Link> <span className="text-slate-600">{t.name}</span></Td>
                          <Td className="whitespace-nowrap text-right font-semibold">{money(t.value)}</Td>
                          <Td className="whitespace-nowrap text-right">{money(t.corrective)}</Td>
                          <Td className="text-right">{t.repairs}</Td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                )}
              </Card>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// ───── Danh sách khoản chi ─────
type Cost = {
  id: number; source: string; category: string; amount: string; costDate: string; description: string | null; isAuto: boolean; assetId: number | null;
  asset: { id: number; code: string; name: string; category: { name: string } } | null;
  repairRequest: { id: number; code: string } | null; maintenanceTask: { id: number; code: string } | null; createdBy: { fullName: string } | null;
};

function CostList() {
  const sp = useSearchParams();
  const router = useRouter();
  const { can } = useAuth();
  const opts = useOptions("categories,assets");
  const [q, setQ] = useState(sp.get("q") ?? "");
  const [f, setF] = useState({
    q: sp.get("q") ?? "", from: sp.get("from") ?? "", to: sp.get("to") ?? "", source: sp.get("source") ?? "", category: sp.get("category") ?? "",
    categoryId: sp.get("categoryId") ?? "", assetId: sp.get("assetId") ?? "", manual: sp.get("manual") ?? "", page: Number(sp.get("page") ?? 1),
  });
  useEffect(() => {
    router.replace(`/chi-phi${qs({ tab: "list", ...f, page: f.page > 1 ? f.page : undefined })}`, { scroll: false });
  }, [f, router]);
  const set = (k: keyof typeof f, v: string | number) => setF((x) => ({ ...x, [k]: v, page: k === "page" ? Number(v) : 1 }));
  const { data, error, loading, reload } = useFetch<{ total: number; page: number; pageSize: number; items: Cost[]; sum: number }>(`/api/costs${qs({ ...f, pageSize: 25 })}`);
  const [edit, setEdit] = useState<Cost | "new" | null>(null);
  const [exporting, setExporting] = useState(false);

  async function remove(c: Cost) {
    if (!confirm(`Xóa khoản chi ${money(c.amount)}: ${c.description ?? ""}?`)) return;
    try {
      await api(`/api/costs/${c.id}`, { method: "DELETE" });
      toast.success("Đã xóa khoản chi");
      reload();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <>
      <Card className="mb-4 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <form className="flex w-full gap-2 sm:w-72" onSubmit={(e) => { e.preventDefault(); set("q", q.trim()); }}>
            <Input placeholder="Tìm nội dung, mã máy…" value={q} onChange={(e) => setQ(e.target.value)} />
            <Button type="submit" variant="secondary" aria-label="Tìm"><Search className="h-4 w-4" /></Button>
          </form>
          <Input type="date" className="w-40" value={f.from} onChange={(e) => set("from", e.target.value)} aria-label="Từ ngày" />
          <span className="text-slate-400">→</span>
          <Input type="date" className="w-40" value={f.to} onChange={(e) => set("to", e.target.value)} aria-label="Đến ngày" />
          <Select className="w-full sm:w-44" value={f.source} onChange={(e) => set("source", e.target.value)} aria-label="Nguồn">
            <option value="">Mọi nguồn</option>
            {Object.entries(COST_SOURCE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
          <Select className="w-full sm:w-40" value={f.category} onChange={(e) => set("category", e.target.value)} aria-label="Loại chi">
            <option value="">Mọi loại chi</option>
            {Object.entries(COST_CATEGORY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
          <Select className="w-full sm:w-52" value={f.categoryId} onChange={(e) => set("categoryId", e.target.value)} aria-label="Nhóm thiết bị">
            <option value="">Mọi nhóm thiết bị</option>
            {opts.categories?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <Select className="w-full sm:w-52" value={f.assetId} onChange={(e) => set("assetId", e.target.value)} aria-label="Máy">
            <option value="">Mọi máy</option>
            {opts.assets?.map((a) => <option key={a.id} value={a.id}>{a.code} – {a.name}</option>)}
          </Select>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.manual === "1"} onChange={(e) => set("manual", e.target.checked ? "1" : "")} /> Chỉ khoản nhập tay</label>
          <div className="flex-1" />
          <Button variant="secondary" loading={exporting} onClick={async () => { setExporting(true); try { await download(`/api/costs/export${qs({ ...f, page: undefined })}`, "chi-phi.xlsx"); } catch (e) { toast.error((e as Error).message); } finally { setExporting(false); } }}>
            <FileSpreadsheet className="h-4 w-4" /> Xuất Excel
          </Button>
          {can("cost.manage") && <Button onClick={() => setEdit("new")}><Plus className="h-4 w-4" /> Ghi chi phí</Button>}
        </div>
        {data && <div className="mt-2 text-sm text-slate-600">Tổng cộng theo bộ lọc: <b className="text-navy-900">{money(data.sum)}</b></div>}
      </Card>
      <Card>
        {error ? <div className="p-4"><ErrorBox message={error} onRetry={reload} /></div> : loading && !data ? <Spinner /> : !data?.items.length ? <Empty text="Không có khoản chi nào" /> : (
          <>
            <Table>
              <thead><tr><Th>Ngày</Th><Th>Máy</Th><Th>Nguồn</Th><Th>Loại</Th><Th>Nội dung</Th><Th className="text-right">Số tiền</Th><Th>Phiếu</Th><Th /></tr></thead>
              <tbody>
                {data.items.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <Td className="whitespace-nowrap">{date(c.costDate)}</Td>
                    <Td>{c.asset ? <Link className="text-brand-700 hover:underline" href={`/tai-san/${c.asset.id}`}><b>{c.asset.code}</b> {c.asset.name}</Link> : <span className="text-slate-500">Chi phí chung</span>}</Td>
                    <Td className="whitespace-nowrap">{labelOf(COST_SOURCE, c.source)}</Td>
                    <Td className="whitespace-nowrap">{labelOf(COST_CATEGORY, c.category)}</Td>
                    <Td className="max-w-sm">{c.description}<div className="text-xs text-slate-400">{c.isAuto ? "Hệ thống tự ghi" : `Nhập tay${c.createdBy ? " – " + c.createdBy.fullName : ""}`}</div></Td>
                    <Td className="whitespace-nowrap text-right font-semibold">{money(c.amount)}</Td>
                    <Td className="whitespace-nowrap text-xs">
                      {c.repairRequest && <Link className="text-brand-700 hover:underline" href={`/sua-chua/${c.repairRequest.id}`}>{c.repairRequest.code}</Link>}
                      {c.maintenanceTask && <Link className="text-brand-700 hover:underline" href={`/viec-bao-tri/${c.maintenanceTask.id}`}>{c.maintenanceTask.code}</Link>}
                    </Td>
                    <Td className="whitespace-nowrap">
                      {can("cost.manage") && !c.isAuto && (
                        <>
                          <Button size="sm" variant="ghost" aria-label="Sửa" onClick={() => setEdit(c)}><Pencil className="h-4 w-4" /></Button>
                          <Button size="sm" variant="ghost" aria-label="Xóa" className="text-red-600" onClick={() => remove(c)}><Trash2 className="h-4 w-4" /></Button>
                        </>
                      )}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={(p) => set("page", p)} />
          </>
        )}
      </Card>
      {edit && <CostDialog cost={edit === "new" ? null : edit} assets={opts.assets ?? []} onClose={() => setEdit(null)} onDone={reload} />}
    </>
  );
}

function CostDialog({ cost, assets, onClose, onDone }: { cost: Cost | null; assets: { id: number; code: string; name: string }[]; onClose: () => void; onDone: () => void }) {
  const [v, setV] = useState({
    assetId: cost?.assetId ? String(cost.assetId) : "", source: cost?.source ?? "OTHER", category: cost?.category ?? "OUTSOURCE",
    amount: cost ? String(Number(cost.amount)) : "", costDate: toDateInput(cost?.costDate ?? new Date()), description: cost?.description ?? "",
  });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof v, val: string) => setV((x) => ({ ...x, [k]: val }));
  async function save() {
    setBusy(true);
    setErrs({});
    try {
      const body = { ...v, assetId: v.assetId ? Number(v.assetId) : null };
      await api(cost ? `/api/costs/${cost.id}` : "/api/costs", { method: cost ? "PATCH" : "POST", json: body });
      toast.success("Đã lưu khoản chi");
      onClose();
      onDone();
    } catch (e) {
      if (e instanceof ApiError && Array.isArray(e.details)) setErrs(Object.fromEntries((e.details as { field: string; message: string }[]).map((d) => [d.field, d.message])));
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open onClose={onClose} title={cost ? "Sửa khoản chi" : "Ghi chi phí phát sinh"} footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button loading={busy} onClick={save}>Lưu</Button></>}>
      <p className="mb-3 text-sm text-slate-600">Dùng cho khoản chi ngoài phiếu: thuê ngoài, mua thiết bị thay thế, chi phí khác. Chi phí của phiếu sửa chữa, bảo trì và xuất kho được hệ thống tự ghi.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Máy" className="sm:col-span-2" hint="Để trống nếu là chi phí chung toàn xưởng" error={errs.assetId}>
          <Select value={v.assetId} onChange={(e) => set("assetId", e.target.value)}>
            <option value="">— Chi phí chung —</option>
            {assets.map((a) => <option key={a.id} value={a.id}>{a.code} – {a.name}</option>)}
          </Select>
        </Field>
        <Field label="Nguồn" required error={errs.source}>
          <Select value={v.source} onChange={(e) => set("source", e.target.value)}>
            {Object.entries(COST_SOURCE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
        </Field>
        <Field label="Loại chi" required error={errs.category}>
          <Select value={v.category} onChange={(e) => set("category", e.target.value)}>
            {Object.entries(COST_CATEGORY).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
        </Field>
        <Field label="Số tiền (đồng)" required error={errs.amount}><Input type="number" min={0} inputMode="numeric" value={v.amount} onChange={(e) => set("amount", e.target.value)} /></Field>
        <Field label="Ngày chi" required error={errs.costDate}><Input type="date" value={v.costDate} onChange={(e) => set("costDate", e.target.value)} /></Field>
        <Field label="Nội dung chi" required className="sm:col-span-2" error={errs.description}><Input value={v.description} onChange={(e) => set("description", e.target.value)} placeholder="Ví dụ: Thuê ngoài quấn lại động cơ máy sấy" /></Field>
      </div>
    </Dialog>
  );
}

// ───── Ngân sách ─────
type Budget = { id: number; year: number; month: number | null; categoryId: number | null; amount: string; note: string | null; category: { id: number; name: string } | null };

function Budgets() {
  const { can } = useAuth();
  const opts = useOptions("categories");
  const [year, setYear] = useState(thisYear);
  const [categoryId, setCategoryId] = useState("");
  const { data, error, reload } = useFetch<{ year: number; items: Budget[] }>(`/api/budgets?year=${year}`);
  const stats = useFetch<Stats>(`/api/costs/stats${qs({ year, categoryId })}`);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const manage = can("budget.manage");

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <Spinner />;
  const scoped = data.items.filter((b) => String(b.categoryId ?? "") === categoryId);
  const find = (month: number | null) => scoped.find((b) => b.month === month);
  const key = (month: number | null) => `${categoryId}|${month ?? "y"}`;
  const valueOf = (month: number | null) => draft[key(month)] ?? (find(month) ? String(Number(find(month)!.amount)) : "");
  const spent = (month: number | null) => (stats.data ? (month == null ? stats.data.total : stats.data.months[month - 1].total) : null);

  async function saveAll() {
    const changes = Object.entries(draft).filter(([k]) => k.startsWith(`${categoryId}|`));
    if (!changes.length) return;
    setBusy(true);
    try {
      for (const [k, val] of changes) {
        const m = k.split("|")[1];
        const month = m === "y" ? null : Number(m);
        const existing = find(month);
        if (val.trim() === "") {
          if (existing) await api(`/api/budgets/${existing.id}`, { method: "DELETE" });
          continue;
        }
        await api("/api/budgets", { method: "PUT", json: { year, month, categoryId: categoryId ? Number(categoryId) : null, amount: val } });
      }
      toast.success("Đã lưu ngân sách");
      setDraft({});
      reload();
      stats.reload();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const rows: (number | null)[] = [null, ...Array.from({ length: 12 }, (_, i) => i + 1)];
  const dirty = Object.keys(draft).some((k) => k.startsWith(`${categoryId}|`));
  return (
    <div>
      <Card className="mb-4 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <Select className="w-32" value={year} onChange={(e) => { setYear(Number(e.target.value)); setDraft({}); }} aria-label="Năm">
            {YEARS.map((y) => <option key={y} value={y}>Năm {y}</option>)}
          </Select>
          <Select className="w-full sm:w-64" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} aria-label="Phạm vi">
            <option value="">Toàn xưởng</option>
            {opts.categories?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <div className="flex-1" />
          {manage && <Button loading={busy} disabled={!dirty} onClick={saveAll}>Lưu ngân sách</Button>}
        </div>
        <p className="mt-2 text-sm text-slate-500">
          Đặt ngân sách cho cả năm và từng tháng. Khi chi vượt, tab Tổng quan sẽ báo đỏ và hệ thống gửi thông báo cho người quản lý chi phí. Xóa trắng ô rồi bấm Lưu để bỏ ngân sách.
        </p>
      </Card>
      <Card>
        <Table>
          <thead><tr><Th>Kỳ</Th><Th className="text-right">Ngân sách (đồng)</Th><Th className="text-right">Đã chi</Th><Th className="text-right">Còn lại</Th><Th /></tr></thead>
          <tbody>
            {rows.map((m) => {
              const b = Number(valueOf(m) || NaN);
              const s = spent(m);
              const left = !Number.isNaN(b) && s != null ? b - s : null;
              return (
                <tr key={m ?? "y"} className={m == null ? "bg-slate-50 font-semibold" : undefined}>
                  <Td>{m == null ? `Cả năm ${year}` : `Tháng ${m}`}</Td>
                  <Td className="text-right">
                    {manage ? (
                      <Input className="ml-auto w-44 text-right" type="number" min={0} inputMode="numeric" value={valueOf(m)} placeholder="Chưa đặt"
                        onChange={(e) => setDraft((d) => ({ ...d, [key(m)]: e.target.value }))} />
                    ) : valueOf(m) ? money(valueOf(m)) : "—"}
                  </Td>
                  <Td className="text-right">{s != null ? money(s) : "…"}</Td>
                  <Td className={`text-right ${left != null && left < 0 ? "text-red-600" : "text-emerald-700"}`}>{left != null ? money(left) : "—"}</Td>
                  <Td>{left != null && left < 0 && <Badge color="red">Vượt</Badge>}</Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </Card>
    </div>
  );
}
