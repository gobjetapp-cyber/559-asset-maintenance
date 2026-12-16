"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { AlertTriangle, Armchair, FileSpreadsheet, Plus, Search, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { api, download, qs, useFetch } from "@/lib/client";
import { useAuth } from "@/components/auth-provider";
import { Button, Card, Dialog, Empty, ErrorBox, Field, Input, PageHeader, Pagination, Select, Spinner, StatCard, StatusBadge, Table, Td, Textarea, Th } from "@/components/ui";
import { date, money, num, toDateInput } from "@/lib/format";
import { TOOL_STATUS } from "@/lib/labels";

type Tool = {
  id: number; code: string; name: string; section: string | null; groupCode: string | null; unit: string | null; quantity: number; damagedQty: number;
  value: string | null; inServiceDate: string | null; inServiceText: string | null; location: string | null; usedBy: string | null; status: string;
  condition: string | null; note: string | null; needsReview: string | null;
};
type Data = {
  total: number; page: number; pageSize: number; items: Tool[];
  summary: { quantity: number; damagedQty: number; value: number; byStatus: Record<string, { rows: number; quantity: number }> };
  sections: string[]; usedBy: string[]; reviewCount: number;
};

export default function ToolsPage() {
  const sp = useSearchParams();
  const router = useRouter();
  const { can } = useAuth();
  const init = (k: string) => sp.get(k) ?? "";
  const [q, setQ] = useState(init("q"));
  const [f, setF] = useState({ q: init("q"), section: init("section"), status: init("status"), usedBy: init("usedBy"), review: init("review"), damaged: init("damaged"), sort: init("sort"), page: Number(sp.get("page") ?? 1) });
  useEffect(() => {
    router.replace(`/cong-cu${qs({ ...f, page: f.page > 1 ? f.page : undefined })}`, { scroll: false });
  }, [f, router]);
  const { data, error, loading, reload } = useFetch<Data>(`/api/tools${qs({ ...f, pageSize: 25 })}`);
  const set = (k: keyof typeof f, v: string | number) => setF((x) => ({ ...x, [k]: v, page: k === "page" ? Number(v) : 1 }));
  const [edit, setEdit] = useState<Tool | "new" | null>(null);
  const [exporting, setExporting] = useState(false);
  const bs = data?.summary.byStatus ?? {};
  const qty = (s: string) => bs[s]?.quantity ?? 0;

  return (
    <div>
      <PageHeader
        title="Công cụ dụng cụ"
        sub="Danh sách CCDC theo biên bản kiểm kê, tách riêng khỏi tài sản cố định"
        actions={can("asset.create") && <Link href="/cong-cu/nhap"><Button variant="secondary"><Upload className="h-4 w-4" /> Nhập từ Excel</Button></Link>}
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Số món (đang lọc)" value={data ? num(data.summary.quantity, 0) : "…"} sub={data && `${num(data.total, 0)} dòng`} icon={<Armchair className="h-5 w-5" />} />
        <StatCard label="Thành tiền theo sổ" value={data ? money(data.summary.value) : "…"} tone="slate" />
        <StatCard label="Món hư hỏng" value={data ? num(data.summary.damagedQty, 0) : "…"} sub={data && `Đã thanh lý ${qty("DISPOSED")}, không dùng ${qty("UNUSED")}`} tone={data?.summary.damagedQty ? "red" : "green"} href="/cong-cu?damaged=1" />
        <StatCard label="Cần xem lại" value={data ? data.reviewCount : "…"} tone={data?.reviewCount ? "amber" : "green"} icon={<AlertTriangle className="h-5 w-5" />} href="/cong-cu?review=1" />
      </div>
      <Card className="mb-4 p-3">
        <div className="flex flex-wrap gap-2">
          <form className="flex w-full gap-2 sm:w-72" onSubmit={(e) => { e.preventDefault(); set("q", q.trim()); }}>
            <Input placeholder="Tìm mã, tên, nơi để…" value={q} onChange={(e) => setQ(e.target.value)} />
            <Button type="submit" variant="secondary" aria-label="Tìm"><Search className="h-4 w-4" /></Button>
          </form>
          <Select className="w-full sm:w-44" value={f.section} onChange={(e) => set("section", e.target.value)}>
            <option value="">Mọi khu vực</option>
            {data?.sections.map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>
          <Select className="w-full sm:w-40" value={f.status} onChange={(e) => set("status", e.target.value)}>
            <option value="">Mọi tình trạng</option>
            {Object.entries(TOOL_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </Select>
          <Select className="w-full sm:w-40" value={f.usedBy} onChange={(e) => set("usedBy", e.target.value)}>
            <option value="">Mọi bộ phận dùng</option>
            {data?.usedBy.map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.damaged === "1"} onChange={(e) => set("damaged", e.target.checked ? "1" : "")} /> Có món hỏng</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.review === "1"} onChange={(e) => set("review", e.target.checked ? "1" : "")} /> Cần xem lại</label>
          <div className="flex-1" />
          <Button variant="secondary" loading={exporting} onClick={async () => { setExporting(true); try { await download(`/api/tools/export${qs({ ...f, page: undefined })}`, "cong-cu-dung-cu.xlsx"); } catch (e) { toast.error((e as Error).message); } finally { setExporting(false); } }}>
            <FileSpreadsheet className="h-4 w-4" /> Xuất Excel
          </Button>
          {can("asset.create") && <Button onClick={() => setEdit("new")}><Plus className="h-4 w-4" /> Thêm</Button>}
        </div>
      </Card>
      <Card>
        {error ? <div className="p-4"><ErrorBox message={error} onRetry={reload} /></div> : loading && !data ? <Spinner /> : !data?.items.length ? (
          <Empty text="Chưa có công cụ dụng cụ nào">
            {can("asset.create") && <Link href="/cong-cu/nhap"><Button variant="secondary" className="mt-3"><Upload className="h-4 w-4" /> Nhập từ biên bản kiểm kê</Button></Link>}
          </Empty>
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th sortKey="code" sort={f.sort} onSort={(s) => set("sort", s)}>Mã</Th>
                  <Th sortKey="name" sort={f.sort} onSort={(s) => set("sort", s)}>Tên</Th>
                  <Th>Khu vực</Th>
                  <Th sortKey="quantity" sort={f.sort} onSort={(s) => set("sort", s)} className="text-right">Số lượng</Th>
                  <Th sortKey="value" sort={f.sort} onSort={(s) => set("sort", s)} className="text-right">Thành tiền</Th>
                  <Th sortKey="inServiceDate" sort={f.sort} onSort={(s) => set("sort", s)}>Ngày dùng</Th>
                  <Th>Nơi để – người dùng</Th>
                  <Th>Tình trạng</Th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((t) => (
                  <tr key={t.id} className="cursor-pointer hover:bg-slate-50" onClick={() => setEdit(t)}>
                    <Td className="whitespace-nowrap font-medium text-brand-700">{t.code}</Td>
                    <Td>
                      <div>{t.name}</div>
                      {t.needsReview && <div className="text-xs text-amber-700">{t.needsReview}</div>}
                    </Td>
                    <Td className="text-slate-600">{t.section ?? "—"}</Td>
                    <Td className="whitespace-nowrap text-right">{t.quantity} {t.unit}{t.damagedQty > 0 && <div className="text-xs text-red-600">hỏng {t.damagedQty}</div>}</Td>
                    <Td className="whitespace-nowrap text-right">{t.value != null ? money(t.value) : "—"}</Td>
                    <Td className="whitespace-nowrap">{t.inServiceDate ? date(t.inServiceDate) : t.inServiceText ?? "—"}</Td>
                    <Td><div>{t.location ?? "—"}</div>{t.usedBy && <div className="text-xs text-slate-500">{t.usedBy}</div>}</Td>
                    <Td><StatusBadge map={TOOL_STATUS} value={t.status} />{t.condition && <div className="mt-1 max-w-56 text-xs text-slate-500">{t.condition}</div>}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={(p) => set("page", p)} />
          </>
        )}
      </Card>
      {edit && <ToolDialog tool={edit === "new" ? null : edit} sections={data?.sections ?? []} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />}
    </div>
  );
}

function ToolDialog({ tool, sections, onClose, onSaved }: { tool: Tool | null; sections: string[]; onClose: () => void; onSaved: () => void }) {
  const { can } = useAuth();
  const canSave = tool ? can("asset.edit") : can("asset.create");
  const [v, setV] = useState({
    name: tool?.name ?? "", section: tool?.section ?? "", unit: tool?.unit ?? "", quantity: String(tool?.quantity ?? 1), damagedQty: String(tool?.damagedQty ?? 0),
    value: tool?.value != null ? String(Number(tool.value)) : "", inServiceDate: toDateInput(tool?.inServiceDate), location: tool?.location ?? "", usedBy: tool?.usedBy ?? "",
    status: tool?.status ?? "IN_USE", note: tool?.note ?? "", clearReview: false,
  });
  const [busy, setBusy] = useState(false);
  const s = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((x) => ({ ...x, [k]: e.target.value }));

  const save = async () => {
    setBusy(true);
    try {
      await api(tool ? `/api/tools/${tool.id}` : "/api/tools", { method: tool ? "PATCH" : "POST", json: v });
      toast.success(tool ? "Đã lưu" : "Đã thêm công cụ dụng cụ");
      onSaved();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!tool || !confirm(`Xoá ${tool.code} – ${tool.name}?`)) return;
    setBusy(true);
    try {
      await api(`/api/tools/${tool.id}`, { method: "DELETE" });
      toast.success("Đã xoá");
      onSaved();
    } catch (e) {
      toast.error((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      wide
      onClose={onClose}
      title={tool ? `${tool.code} – sửa thông tin` : "Thêm công cụ dụng cụ"}
      footer={
        <>
          {tool && can("asset.delete") && <Button variant="ghost" className="mr-auto text-red-600" onClick={remove} disabled={busy}><Trash2 className="h-4 w-4" /> Xoá</Button>}
          <Button variant="secondary" onClick={onClose}>Đóng</Button>
          {canSave && <Button onClick={save} loading={busy}>Lưu</Button>}
        </>
      }
    >
      {tool?.needsReview && (
        <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          <div className="font-medium">Cần xem lại</div>
          <div>{tool.needsReview}</div>
          <label className="mt-2 flex items-center gap-2"><input type="checkbox" checked={v.clearReview} onChange={(e) => setV((x) => ({ ...x, clearReview: e.target.checked }))} /> Đã kiểm tra xong, bỏ đánh dấu</label>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Tên" required className="sm:col-span-2"><Input value={v.name} onChange={s("name")} /></Field>
        <Field label="Khu vực">
          <Input list="tool-sections" value={v.section} onChange={s("section")} />
          <datalist id="tool-sections">{sections.map((x) => <option key={x} value={x} />)}</datalist>
        </Field>
        <Field label="Đơn vị tính"><Input value={v.unit} onChange={s("unit")} placeholder="Cái, bộ…" /></Field>
        <Field label="Số lượng" required><Input type="number" min={0} value={v.quantity} onChange={s("quantity")} /></Field>
        <Field label="Trong đó hư hỏng" hint="Tình trạng Hư hỏng hoặc Đã thanh lý thì tính hỏng cả"><Input type="number" min={0} value={v.damagedQty} onChange={s("damagedQty")} /></Field>
        <Field label="Thành tiền (đồng)"><Input type="number" min={0} value={v.value} onChange={s("value")} /></Field>
        <Field label="Ngày đưa vào dùng" hint={tool?.inServiceText && !tool.inServiceDate ? `Sổ ghi: ${tool.inServiceText}` : undefined}><Input type="date" value={v.inServiceDate} onChange={s("inServiceDate")} /></Field>
        <Field label="Nơi để"><Input value={v.location} onChange={s("location")} /></Field>
        <Field label="Bộ phận dùng"><Input value={v.usedBy} onChange={s("usedBy")} /></Field>
        <Field label="Tình trạng">
          <Select value={v.status} onChange={s("status")}>
            {Object.entries(TOOL_STATUS).map(([k, x]) => <option key={k} value={k}>{x.label}</option>)}
          </Select>
        </Field>
        {tool?.condition && <Field label="Ghi chú tình trạng trên sổ"><div className="text-sm text-slate-600">{tool.condition}</div></Field>}
        <Field label="Ghi chú" className="sm:col-span-2"><Textarea value={v.note} onChange={s("note")} /></Field>
      </div>
    </Dialog>
  );
}
