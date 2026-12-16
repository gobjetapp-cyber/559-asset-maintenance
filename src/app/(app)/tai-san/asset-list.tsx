"use client";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Plus, FileSpreadsheet, Search, AlertTriangle, QrCode, Upload } from "lucide-react";
import { toast } from "sonner";
import { download, qs, useFetch } from "@/lib/client";
import { useAuth } from "@/components/auth-provider";
import { useOptions } from "@/components/shared";
import { Button, Card, Empty, ErrorBox, Input, PageHeader, Pagination, Select, Spinner, StatusBadge, Table, Td, Th } from "@/components/ui";
import { ASSET_STATUS } from "@/lib/labels";
import { date } from "@/lib/format";

type Row = {
  id: number; code: string; name: string; status: string; model: string | null; manufacturer: string | null; commissionDate: string | null;
  category: { name: string }; location: { name: string } | null; department: { name: string } | null; responsibleUser: { fullName: string } | null;
  plans: { nextDueDate: string | null }[]; _count: { repairs: number };
};

export default function AssetList() {
  const sp = useSearchParams();
  const router = useRouter();
  const { can } = useAuth();
  const opts = useOptions("categories,locations,departments");
  const [q, setQ] = useState(sp.get("q") ?? "");
  const [filters, setFilters] = useState({
    q: sp.get("q") ?? "",
    categoryId: sp.get("categoryId") ?? "",
    locationId: sp.get("locationId") ?? "",
    departmentId: sp.get("departmentId") ?? "",
    status: sp.get("status") ?? "",
    includeDisposed: sp.get("includeDisposed") ?? "",
    sort: sp.get("sort") ?? "code",
    page: Number(sp.get("page") ?? 1),
  });
  // Đồng bộ khi tìm nhanh ở thanh trên (so với lần trước ngay trong lúc vẽ, không cần useEffect)
  const nq = sp.get("q") ?? "";
  const [lastQ, setLastQ] = useState(nq);
  if (lastQ !== nq) {
    setLastQ(nq);
    setQ(nq);
    setFilters((f) => (f.q === nq ? f : { ...f, q: nq, page: 1 }));
  }

  const query = qs({ ...filters, pageSize: 20 });
  useEffect(() => {
    router.replace(`/tai-san${qs({ ...filters, page: filters.page > 1 ? filters.page : undefined, sort: filters.sort !== "code" ? filters.sort : undefined })}`, { scroll: false });
  }, [filters, router]);
  const { data, error, loading, reload } = useFetch<{ total: number; page: number; pageSize: number; items: Row[] }>(`/api/assets${query}`);
  const set = (k: keyof typeof filters, v: string | number) => setFilters((f) => ({ ...f, [k]: v, page: k === "page" ? Number(v) : 1 }));
  const [exporting, setExporting] = useState(false);

  return (
    <div>
      <PageHeader
        title="Tài sản – thiết bị"
        sub="Danh sách tài sản cố định, máy móc thiết bị của xưởng"
        actions={
          <>
            <Button
              variant="secondary"
              loading={exporting}
              onClick={async () => {
                setExporting(true);
                try {
                  await download(`/api/assets/export${query}`, "tai-san.xlsx");
                } catch (e) {
                  toast.error((e as Error).message);
                } finally {
                  setExporting(false);
                }
              }}
            >
              <FileSpreadsheet className="h-4 w-4" /> Xuất Excel
            </Button>
            <Link href={`/tai-san/tem${qs({ ...filters, page: undefined, sort: filters.sort !== "code" ? filters.sort : undefined })}`} title="In tem QR cho các máy đang lọc">
              <Button variant="secondary">
                <QrCode className="h-4 w-4" /> In tem QR
              </Button>
            </Link>
            {can("asset.create") && (
              <Link href="/tai-san/nhap-tscd" title="Nhập danh mục tài sản cố định từ file Excel">
                <Button variant="secondary">
                  <Upload className="h-4 w-4" /> Nhập TSCĐ từ Excel
                </Button>
              </Link>
            )}
            {can("asset.create") && (
              <Link href="/tai-san/moi">
                <Button>
                  <Plus className="h-4 w-4" /> Thêm tài sản
                </Button>
              </Link>
            )}
          </>
        }
      />
      <Card className="mb-3 p-3">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
          <form
            className="relative lg:col-span-2"
            onSubmit={(e) => {
              e.preventDefault();
              set("q", q.trim());
            }}
          >
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input className="pl-9" placeholder="Tìm theo mã, tên, serial… rồi Enter" value={q} onChange={(e) => setQ(e.target.value)} onBlur={() => q.trim() !== filters.q && set("q", q.trim())} />
          </form>
          <Select value={filters.categoryId} onChange={(e) => set("categoryId", e.target.value)} aria-label="Nhóm">
            <option value="">Tất cả nhóm</option>
            {opts.categories?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <Select value={filters.locationId} onChange={(e) => set("locationId", e.target.value)} aria-label="Vị trí">
            <option value="">Tất cả vị trí</option>
            {opts.locations?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <Select value={filters.departmentId} onChange={(e) => set("departmentId", e.target.value)} aria-label="Bộ phận">
            <option value="">Tất cả bộ phận</option>
            {opts.departments?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <Select value={filters.status} onChange={(e) => set("status", e.target.value)} aria-label="Tình trạng">
            <option value="">Mọi tình trạng (trừ đã thanh lý)</option>
            {Object.entries(ASSET_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </Select>
        </div>
      </Card>
      {error && <ErrorBox message={error} onRetry={reload} />}
      <Card>
        {loading && !data ? (
          <Spinner />
        ) : !data?.items.length ? (
          <Empty text="Không có tài sản phù hợp" />
        ) : (
          <>
            {/* Bảng cho máy tính */}
            <Table className="hidden md:block">
              <thead>
                <tr>
                  <Th sortKey="code" sort={filters.sort} onSort={(s) => set("sort", s)}>Mã</Th>
                  <Th sortKey="name" sort={filters.sort} onSort={(s) => set("sort", s)}>Tên tài sản</Th>
                  <Th sortKey="category" sort={filters.sort} onSort={(s) => set("sort", s)}>Nhóm</Th>
                  <Th sortKey="location" sort={filters.sort} onSort={(s) => set("sort", s)}>Vị trí</Th>
                  <Th>Phụ trách</Th>
                  <Th sortKey="commissionDate" sort={filters.sort} onSort={(s) => set("sort", s)}>Đưa vào SD</Th>
                  <Th>Bảo trì tới</Th>
                  <Th sortKey="status" sort={filters.sort} onSort={(s) => set("sort", s)}>Tình trạng</Th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((a) => (
                  <tr key={a.id} className="cursor-pointer hover:bg-brand-50/50" onClick={() => router.push(`/tai-san/${a.id}`)}>
                    <Td className="font-semibold text-brand-700">{a.code}</Td>
                    <Td>
                      <div className="font-medium">{a.name}</div>
                      <div className="text-xs text-slate-500">{[a.manufacturer, a.model].filter(Boolean).join(" · ")}</div>
                    </Td>
                    <Td>{a.category.name}</Td>
                    <Td>{a.location?.name ?? "—"}</Td>
                    <Td>{a.responsibleUser?.fullName ?? "—"}</Td>
                    <Td>{date(a.commissionDate)}</Td>
                    <Td><DueText d={a.plans[0]?.nextDueDate} /></Td>
                    <Td>
                      <div className="flex flex-col items-start gap-1">
                        <StatusBadge map={ASSET_STATUS} value={a.status} />
                        {a._count.repairs > 0 && <span className="inline-flex items-center gap-1 text-xs text-red-600"><AlertTriangle className="h-3 w-3" />Có phiếu sửa</span>}
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            {/* Thẻ cho điện thoại */}
            <div className="divide-y divide-slate-100 md:hidden">
              {data.items.map((a) => (
                <Link key={a.id} href={`/tai-san/${a.id}`} className="flex items-start justify-between gap-2 p-3 active:bg-slate-50">
                  <div className="min-w-0">
                    <div className="font-semibold text-brand-700">{a.code}</div>
                    <div className="text-sm font-medium">{a.name}</div>
                    <div className="text-xs text-slate-500">{a.category.name} · {a.location?.name ?? "—"}</div>
                    <div className="text-xs text-slate-500">Bảo trì tới: <DueText d={a.plans[0]?.nextDueDate} /></div>
                  </div>
                  <StatusBadge map={ASSET_STATUS} value={a.status} />
                </Link>
              ))}
            </div>
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={(p) => set("page", p)} />
          </>
        )}
      </Card>
      <label className="mt-2 flex items-center gap-2 text-sm text-slate-600">
        <input type="checkbox" checked={filters.includeDisposed === "1"} onChange={(e) => set("includeDisposed", e.target.checked ? "1" : "")} />
        Hiện cả tài sản đã thanh lý
      </label>
    </div>
  );
}

function DueText({ d }: { d?: string | null }) {
  if (!d) return <span className="text-slate-400">—</span>;
  const today = Date.UTC(new Date().getFullYear(), new Date().getMonth(), new Date().getDate());
  const days = Math.round((new Date(d).getTime() - today) / 86400000);
  const cls = days < 0 ? "font-semibold text-red-600" : days <= 7 ? "font-semibold text-amber-700" : "text-slate-700";
  return <span className={cls}>{date(d)}{days < 0 ? " (quá hạn)" : ""}</span>;
}
