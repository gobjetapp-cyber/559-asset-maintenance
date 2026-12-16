"use client";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { FileSpreadsheet, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { download, qs, useFetch } from "@/lib/client";
import { useAuth } from "@/components/auth-provider";
import { useOptions } from "@/components/shared";
import { Button, Card, Empty, ErrorBox, Input, PageHeader, Pagination, Select, Spinner, StatusBadge, Table, Td, Th } from "@/components/ui";
import { REPAIR_STATUS, SEVERITY } from "@/lib/labels";
import { dateTime, minutesToText, money } from "@/lib/format";

type Row = {
  id: number; code: string; status: string; severity: string; detectedAt: string; description: string; machineStopped: boolean;
  asset: { id: number; code: string; name: string }; reporter: { fullName: string } | null; technician: { fullName: string } | null;
  record: { downtimeMinutes: number | null; laborCost: string; materialCost: string; outsourceCost: string } | null;
};

export default function RepairList() {
  const sp = useSearchParams();
  const router = useRouter();
  const { can, me } = useAuth();
  const opts = useOptions("categories,assets");
  const [q, setQ] = useState(sp.get("q") ?? "");
  const [f, setF] = useState({
    q: sp.get("q") ?? "", status: sp.get("status") ?? (me.roleCode === "OPERATOR" ? "" : "open"), severity: sp.get("severity") ?? "",
    categoryId: sp.get("categoryId") ?? "", assetId: sp.get("assetId") ?? "", from: sp.get("from") ?? "", to: sp.get("to") ?? "",
    mine: sp.get("mine") ?? "", page: Number(sp.get("page") ?? 1),
  });
  useEffect(() => {
    router.replace(`/sua-chua${qs({ ...f, page: f.page > 1 ? f.page : undefined })}`, { scroll: false });
  }, [f, router]);
  const { data, error, loading, reload } = useFetch<{ total: number; page: number; pageSize: number; items: Row[] }>(`/api/repairs${qs({ ...f, pageSize: 20 })}`);
  const set = (k: keyof typeof f, v: string | number) => setF((x) => ({ ...x, [k]: v, page: k === "page" ? Number(v) : 1 }));
  const [exporting, setExporting] = useState(false);

  return (
    <div>
      <PageHeader
        title="Phiếu sửa chữa"
        sub="Theo dõi sự cố từ lúc báo hỏng đến khi nghiệm thu"
        actions={
          <>
            <Button variant="secondary" loading={exporting} onClick={async () => {
              setExporting(true);
              try { await download(`/api/repairs/export${qs({ ...f, page: undefined })}`, "phieu-sua-chua.xlsx"); } catch (e) { toast.error((e as Error).message); } finally { setExporting(false); }
            }}><FileSpreadsheet className="h-4 w-4" /> Xuất Excel</Button>
            {can("repair.create") && <Link href="/bao-hong"><Button><Plus className="h-4 w-4" /> Báo hỏng</Button></Link>}
          </>
        }
      />
      <Card className="mb-4 p-3">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <form className="flex gap-2 sm:col-span-2" onSubmit={(e) => { e.preventDefault(); set("q", q.trim()); }}>
            <Input placeholder="Tìm mã phiếu, mã máy, mô tả…" value={q} onChange={(e) => setQ(e.target.value)} />
            <Button type="submit" variant="secondary" aria-label="Tìm"><Search className="h-4 w-4" /></Button>
          </form>
          <Select value={f.status} onChange={(e) => set("status", e.target.value)}>
            <option value="">Mọi trạng thái</option>
            <option value="open">Chưa xong (đang mở)</option>
            {Object.entries(REPAIR_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </Select>
          <Select value={f.severity} onChange={(e) => set("severity", e.target.value)}>
            <option value="">Mọi mức độ</option>
            {Object.entries(SEVERITY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </Select>
          <Select value={f.categoryId} onChange={(e) => set("categoryId", e.target.value)}>
            <option value="">Mọi nhóm thiết bị</option>
            {opts.categories?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <Select value={f.assetId} onChange={(e) => set("assetId", e.target.value)}>
            <option value="">Mọi thiết bị</option>
            {opts.assets?.map((a) => <option key={a.id} value={a.id}>{a.code} – {a.name}</option>)}
          </Select>
          <div className="flex items-center gap-1 sm:col-span-2">
            <Input type="date" value={f.from} onChange={(e) => set("from", e.target.value)} aria-label="Từ ngày" />
            <span className="text-slate-400">→</span>
            <Input type="date" value={f.to} onChange={(e) => set("to", e.target.value)} aria-label="Đến ngày" />
            <label className="ml-2 flex items-center gap-1 whitespace-nowrap text-sm"><input type="checkbox" checked={f.mine === "1"} onChange={(e) => set("mine", e.target.checked ? "1" : "")} /> Của tôi</label>
          </div>
        </div>
      </Card>
      <Card>
        {error ? <div className="p-4"><ErrorBox message={error} onRetry={reload} /></div> : loading && !data ? <Spinner /> : !data?.items.length ? <Empty text="Không có phiếu nào" /> : (
          <>
            <Table>
              <thead><tr><Th>Mã phiếu</Th><Th>Thiết bị</Th><Th>Sự cố</Th><Th>Mức độ</Th><Th>Phát hiện</Th><Th>Kỹ thuật</Th><Th>Dừng máy</Th><Th>Chi phí</Th><Th>Trạng thái</Th></tr></thead>
              <tbody>
                {data.items.map((r) => {
                  const cost = r.record ? Number(r.record.laborCost) + Number(r.record.materialCost) + Number(r.record.outsourceCost) : 0;
                  return (
                    <tr key={r.id} className="hover:bg-slate-50">
                      <Td><Link className="font-medium text-brand-700 hover:underline" href={`/sua-chua/${r.id}`}>{r.code}</Link></Td>
                      <Td><Link href={`/tai-san/${r.asset.id}`} className="hover:underline"><b>{r.asset.code}</b> <span className="text-slate-500">{r.asset.name}</span></Link></Td>
                      <Td className="max-w-xs"><Link href={`/sua-chua/${r.id}`} className="line-clamp-2 hover:underline">{r.description}</Link><div className="text-xs text-slate-400">Báo: {r.reporter?.fullName ?? "—"}</div></Td>
                      <Td><StatusBadge map={SEVERITY} value={r.severity} /></Td>
                      <Td className="whitespace-nowrap">{dateTime(r.detectedAt)}</Td>
                      <Td>{r.technician?.fullName ?? "—"}</Td>
                      <Td className="whitespace-nowrap">{r.record?.downtimeMinutes ? minutesToText(r.record.downtimeMinutes) : r.machineStopped && !["COMPLETED", "CANCELLED"].includes(r.status) ? <span className="text-red-600">Đang dừng</span> : "—"}</Td>
                      <Td className="whitespace-nowrap">{cost ? money(cost) : "—"}</Td>
                      <Td><StatusBadge map={REPAIR_STATUS} value={r.status} /></Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={(p) => set("page", p)} />
          </>
        )}
      </Card>
    </div>
  );
}
