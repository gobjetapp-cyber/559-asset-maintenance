"use client";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AlertTriangle, ArrowDownToLine, ArrowUpFromLine, ClipboardList, FileSpreadsheet, Plus, Search, ShoppingCart } from "lucide-react";
import { toast } from "sonner";
import { download, qs, useFetch } from "@/lib/client";
import { useAuth } from "@/components/auth-provider";
import { Badge, Button, Card, Empty, ErrorBox, Input, PageHeader, Pagination, Select, Spinner, StatCard, StatusBadge, Table, Tabs, Td, Th } from "@/components/ui";
import { money, num, dateTime } from "@/lib/format";
import { TXN_TYPE } from "@/lib/labels";
import { PartFormDialog, StockDialog, type PartLite, type StockType } from "./part-dialogs";
import { InstallDialog, InstallTable, type InstallList } from "@/components/installations";

type Part = PartLite & { groupName: string | null; storageLocation: string | null; isActive: boolean; isLow: boolean; supplier: { name: string } | null; _count: { assets: number } };
type Txn = {
  id: number; code: string; type: string; quantity: string; unitPrice: string; totalAmount: string; balanceAfter: string; note: string | null; createdAt: string;
  sparePart: { id: number; code: string; name: string; unit: string }; performedBy: { fullName: string } | null; supplier: { name: string } | null;
  asset: { id: number; code: string } | null; repairRequest: { id: number; code: string } | null; maintenanceTask: { id: number; code: string } | null;
};

export default function PartsPage() {
  const sp = useSearchParams();
  type Tab = "parts" | "installed" | "buy" | "txns";
  const init = sp.get("tab");
  const [tab, setTab] = useState<Tab>(init === "txns" || init === "installed" || init === "buy" ? init : "parts");
  return (
    <div>
      <PageHeader title="Vật tư – phụ tùng" sub="Tồn kho, nhập – xuất – kiểm kê, linh kiện trên máy, vật tư cần mua" />
      <Tabs
        tabs={[{ key: "parts", label: "Tồn kho" }, { key: "installed", label: "Linh kiện trên máy" }, { key: "buy", label: "Cần mua" }, { key: "txns", label: "Lịch sử nhập – xuất" }]}
        value={tab}
        onChange={setTab}
      />
      {tab === "parts" ? <PartsTab /> : tab === "installed" ? <InstalledTab /> : tab === "buy" ? <BuyTab /> : <TxnTab />}
    </div>
  );
}

function PartsTab() {
  const sp = useSearchParams();
  const router = useRouter();
  const { can } = useAuth();
  const [q, setQ] = useState(sp.get("q") ?? "");
  const [f, setF] = useState({ q: sp.get("q") ?? "", group: sp.get("group") ?? "", low: sp.get("low") ?? "", active: sp.get("active") ?? "", page: Number(sp.get("page") ?? 1) });
  useEffect(() => {
    router.replace(`/vat-tu${qs({ ...f, page: f.page > 1 ? f.page : undefined })}`, { scroll: false });
  }, [f, router]);
  const { data, error, loading, reload } = useFetch<{ total: number; page: number; pageSize: number; items: Part[]; groups: string[]; lowCount: number; stockValue: number }>(`/api/parts${qs({ ...f, pageSize: 25 })}`);
  const set = (k: keyof typeof f, v: string | number) => setF((x) => ({ ...x, [k]: v, page: k === "page" ? Number(v) : 1 }));
  const [form, setForm] = useState(false);
  const [stock, setStock] = useState<{ part: Part; type: StockType } | null>(null);
  const [exporting, setExporting] = useState(false);

  return (
    <>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <StatCard label="Mặt hàng đang dùng" value={data ? num(data.total, 0) : "…"} icon={<ClipboardList className="h-5 w-5" />} />
        <StatCard label="Dưới mức tối thiểu" value={data ? data.lowCount : "…"} tone={data?.lowCount ? "red" : "green"} icon={<AlertTriangle className="h-5 w-5" />} href="/vat-tu?low=1" />
        <StatCard label="Giá trị tồn kho" value={data ? money(data.stockValue) : "…"} tone="slate" />
      </div>
      <Card className="mb-4 p-3">
        <div className="flex flex-wrap gap-2">
          <form className="flex w-full gap-2 sm:w-80" onSubmit={(e) => { e.preventDefault(); set("q", q.trim()); }}>
            <Input placeholder="Tìm mã, tên vật tư…" value={q} onChange={(e) => setQ(e.target.value)} />
            <Button type="submit" variant="secondary" aria-label="Tìm"><Search className="h-4 w-4" /></Button>
          </form>
          <Select className="w-full sm:w-44" value={f.group} onChange={(e) => set("group", e.target.value)}>
            <option value="">Mọi nhóm</option>
            {data?.groups.map((g) => <option key={g} value={g}>{g}</option>)}
          </Select>
          <Select className="w-full sm:w-44" value={f.active} onChange={(e) => set("active", e.target.value)}>
            <option value="">Đang sử dụng</option>
            <option value="0">Đã ngừng dùng</option>
            <option value="all">Tất cả</option>
          </Select>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.low === "1"} onChange={(e) => set("low", e.target.checked ? "1" : "")} /> Chỉ hàng sắp hết</label>
          <div className="flex-1" />
          <Button variant="secondary" loading={exporting} onClick={async () => { setExporting(true); try { await download(`/api/parts/export${qs({ ...f, page: undefined })}`, "ton-kho.xlsx"); } catch (e) { toast.error((e as Error).message); } finally { setExporting(false); } }}>
            <FileSpreadsheet className="h-4 w-4" /> Xuất Excel
          </Button>
          {can("part.manage") && <Button onClick={() => setForm(true)}><Plus className="h-4 w-4" /> Thêm vật tư</Button>}
        </div>
      </Card>
      <Card>
        {error ? <div className="p-4"><ErrorBox message={error} onRetry={reload} /></div> : loading && !data ? <Spinner /> : !data?.items.length ? <Empty text="Không có vật tư nào" /> : (
          <>
            <Table>
              <thead><tr><Th>Mã</Th><Th>Tên vật tư</Th><Th>Nhóm</Th><Th className="text-right">Tồn</Th><Th className="text-right">Tối thiểu</Th><Th className="text-right">Đơn giá</Th><Th>Vị trí</Th><Th /></tr></thead>
              <tbody>
                {data.items.map((p) => (
                  <tr key={p.id} className={p.isLow ? "bg-red-50/40" : "hover:bg-slate-50"}>
                    <Td><Link className="font-medium text-brand-700 hover:underline" href={`/vat-tu/${p.id}`}>{p.code}</Link></Td>
                    <Td><Link href={`/vat-tu/${p.id}`} className="hover:underline">{p.name}</Link>{!p.isActive && <Badge color="zinc" className="ml-1">Ngừng dùng</Badge>}<div className="text-xs text-slate-400">{p.supplier?.name}</div></Td>
                    <Td>{p.groupName ?? "—"}</Td>
                    <Td className="whitespace-nowrap text-right font-semibold">{num(p.quantityOnHand)} {p.unit} {p.isLow && <AlertTriangle className="inline h-4 w-4 text-red-600" aria-label="Dưới mức tối thiểu" />}</Td>
                    <Td className="text-right text-slate-500">{num(p.minQuantity)}</Td>
                    <Td className="whitespace-nowrap text-right">{money(p.unitPrice)}</Td>
                    <Td>{p.storageLocation ?? "—"}</Td>
                    <Td className="whitespace-nowrap">
                      {can("stock.in") && <Button size="sm" variant="ghost" title="Nhập kho" onClick={() => setStock({ part: p, type: "IN" })}><ArrowDownToLine className="h-4 w-4 text-emerald-600" /> Nhập</Button>}
                      {can("stock.out") && <Button size="sm" variant="ghost" title="Xuất kho" disabled={Number(p.quantityOnHand) <= 0} onClick={() => setStock({ part: p, type: "OUT" })}><ArrowUpFromLine className="h-4 w-4 text-red-600" /> Xuất</Button>}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={(p) => set("page", p)} />
          </>
        )}
      </Card>
      {form && <PartFormDialog part={null} groups={data?.groups ?? []} onClose={() => setForm(false)} onDone={(id) => router.push(`/vat-tu/${id}`)} />}
      {stock && <StockDialog part={stock.part} type={stock.type} onClose={() => setStock(null)} onDone={reload} />}
    </>
  );
}

export function TxnTable({ items }: { items: Txn[] }) {
  return (
    <Table>
      <thead><tr><Th>Phiếu</Th><Th>Thời gian</Th><Th>Loại</Th><Th>Vật tư</Th><Th className="text-right">Số lượng</Th><Th className="text-right">Thành tiền</Th><Th className="text-right">Tồn sau</Th><Th>Dùng cho / nguồn</Th><Th>Người làm</Th></tr></thead>
      <tbody>
        {items.map((t) => (
          <tr key={t.id} className="hover:bg-slate-50">
            <Td className="whitespace-nowrap font-medium">{t.code}</Td>
            <Td className="whitespace-nowrap">{dateTime(t.createdAt)}</Td>
            <Td><StatusBadge map={TXN_TYPE} value={t.type} /></Td>
            <Td><Link className="hover:underline" href={`/vat-tu/${t.sparePart.id}`}><b>{t.sparePart.code}</b> {t.sparePart.name}</Link></Td>
            <Td className={`whitespace-nowrap text-right font-semibold ${Number(t.quantity) < 0 ? "text-red-600" : "text-emerald-700"}`}>{Number(t.quantity) > 0 ? "+" : ""}{num(t.quantity)} {t.sparePart.unit}</Td>
            <Td className="whitespace-nowrap text-right">{money(t.totalAmount)}</Td>
            <Td className="text-right">{num(t.balanceAfter)}</Td>
            <Td className="text-xs">
              {t.repairRequest && <Link className="mr-1 text-brand-700 hover:underline" href={`/sua-chua/${t.repairRequest.id}`}>{t.repairRequest.code}</Link>}
              {t.maintenanceTask && <Link className="mr-1 text-brand-700 hover:underline" href={`/viec-bao-tri/${t.maintenanceTask.id}`}>{t.maintenanceTask.code}</Link>}
              {t.asset && <Link className="mr-1 hover:underline" href={`/tai-san/${t.asset.id}`}>{t.asset.code}</Link>}
              {t.supplier && <span>{t.supplier.name}</span>}
              {t.note && <div className="text-slate-500">{t.note}</div>}
            </Td>
            <Td>{t.performedBy?.fullName ?? "—"}</Td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

function TxnTab() {
  const [f, setF] = useState({ type: "", from: "", to: "", q: "", page: 1 });
  const [q, setQ] = useState("");
  const set = (k: keyof typeof f, v: string | number) => setF((x) => ({ ...x, [k]: v, page: k === "page" ? Number(v) : 1 }));
  const { data, error, loading, reload } = useFetch<{ total: number; page: number; pageSize: number; items: Txn[]; sums: Record<string, { count: number; amount: number }> }>(`/api/inventory${qs({ ...f, pageSize: 30 })}`);
  const [exporting, setExporting] = useState(false);
  return (
    <>
      <Card className="mb-4 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <form className="flex w-full gap-2 sm:w-72" onSubmit={(e) => { e.preventDefault(); set("q", q.trim()); }}>
            <Input placeholder="Tìm mã phiếu, vật tư, ghi chú…" value={q} onChange={(e) => setQ(e.target.value)} />
            <Button type="submit" variant="secondary" aria-label="Tìm"><Search className="h-4 w-4" /></Button>
          </form>
          <Select className="w-full sm:w-40" value={f.type} onChange={(e) => set("type", e.target.value)}>
            <option value="">Mọi loại phiếu</option>
            {Object.entries(TXN_TYPE).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </Select>
          <Input type="date" className="w-40" value={f.from} onChange={(e) => set("from", e.target.value)} aria-label="Từ ngày" />
          <span className="text-slate-400">→</span>
          <Input type="date" className="w-40" value={f.to} onChange={(e) => set("to", e.target.value)} aria-label="Đến ngày" />
          <div className="flex-1" />
          <Button variant="secondary" loading={exporting} onClick={async () => { setExporting(true); try { await download(`/api/inventory/export${qs({ ...f, page: undefined })}`, "nhap-xuat.xlsx"); } catch (e) { toast.error((e as Error).message); } finally { setExporting(false); } }}>
            <FileSpreadsheet className="h-4 w-4" /> Xuất Excel
          </Button>
        </div>
        {data && (
          <div className="mt-2 flex flex-wrap gap-3 text-sm text-slate-600">
            <span>Nhập: <b>{data.sums.IN?.count ?? 0}</b> phiếu · {money(data.sums.IN?.amount ?? 0)}</span>
            <span>Xuất: <b>{data.sums.OUT?.count ?? 0}</b> phiếu · {money(data.sums.OUT?.amount ?? 0)}</span>
            <span>Điều chỉnh: <b>{data.sums.ADJUST?.count ?? 0}</b> phiếu</span>
          </div>
        )}
      </Card>
      <Card>
        {error ? <div className="p-4"><ErrorBox message={error} onRetry={reload} /></div> : loading && !data ? <Spinner /> : !data?.items.length ? <Empty /> : (
          <>
            <TxnTable items={data.items} />
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={(p) => set("page", p)} />
          </>
        )}
      </Card>
    </>
  );
}

/** Linh kiện đang lắp / đã thay trên các máy, kèm thời gian đã dùng */
function InstalledTab() {
  const { can } = useAuth();
  const [f, setF] = useState({ state: "open", due: "", q: "" });
  const [q, setQ] = useState("");
  const { data, error, loading, reload } = useFetch<InstallList>(`/api/installations${qs(f)}`);
  const [adding, setAdding] = useState(false);
  const [exporting, setExporting] = useState(false);
  return (
    <>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <StatCard label="Linh kiện đang lắp" value={data ? data.openCount : "…"} icon={<ClipboardList className="h-5 w-5" />} />
        <StatCard label="Sắp đến hạn / quá tuổi thọ" value={data ? data.dueCount : "…"} tone={data?.dueCount ? "amber" : "green"} icon={<AlertTriangle className="h-5 w-5" />} />
        <StatCard label="Tuổi thọ trung bình (đã thay)" value={data?.average.days != null ? `${data.average.days} ngày` : "—"} sub={data?.average.count ? `${data.average.count} lần thay${data.average.hours != null ? ` · ${num(data.average.hours, 0)} giờ chạy` : ""}` : "Chưa có lần thay nào"} tone="slate" />
      </div>
      <Card className="mb-4 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <form className="flex w-full gap-2 sm:w-72" onSubmit={(e) => { e.preventDefault(); setF((x) => ({ ...x, q: q.trim() })); }}>
            <Input placeholder="Tìm máy, linh kiện…" value={q} onChange={(e) => setQ(e.target.value)} />
            <Button type="submit" variant="secondary" aria-label="Tìm"><Search className="h-4 w-4" /></Button>
          </form>
          <Select className="w-full sm:w-44" value={f.state} onChange={(e) => setF((x) => ({ ...x, state: e.target.value }))}>
            <option value="open">Đang lắp trên máy</option>
            <option value="removed">Đã tháo / đã thay</option>
            <option value="all">Tất cả</option>
          </Select>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.due === "1"} onChange={(e) => setF((x) => ({ ...x, due: e.target.checked ? "1" : "" }))} /> Chỉ cái sắp đến hạn thay</label>
          <div className="flex-1" />
          <Button variant="secondary" loading={exporting} onClick={async () => { setExporting(true); try { await download(`/api/installations/export${qs(f)}`, "linh-kien-tren-may.xlsx"); } catch (e) { toast.error((e as Error).message); } finally { setExporting(false); } }}>
            <FileSpreadsheet className="h-4 w-4" /> Xuất Excel
          </Button>
          {can("stock.out") && <Button onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> Ghi nhận đang lắp sẵn</Button>}
        </div>
        <p className="mt-2 text-xs text-slate-500">Mỗi lần xuất kho linh kiện cho máy (trong phiếu sửa chữa, việc bảo trì hoặc xuất kho chọn máy) sẽ ghi ngày lắp. Chỉ áp dụng cho vật tư có chọn “theo dõi thời gian sử dụng”.</p>
      </Card>
      <Card>
        {error ? <div className="p-4"><ErrorBox message={error} onRetry={reload} /></div> : loading && !data ? <Spinner /> : !data?.items.length ? <Empty text="Chưa có linh kiện nào được ghi lắp trên máy" /> : <InstallTable items={data.items} onChanged={reload} />}
      </Card>
      {adding && <InstallDialog onClose={() => setAdding(false)} onDone={reload} />}
    </>
  );
}

type BuyItem = { id: number; code: string; name: string; unit: string; supplier: string | null; onHand: number; minQuantity: number; dueQty: number; buy: number; unitPrice: number; amount: number; reason: string };

/** Vật tư đề xuất mua: dưới mức tối thiểu hoặc không đủ cho linh kiện sắp đến hạn thay */
function BuyTab() {
  const { data, error, loading, reload } = useFetch<{ items: BuyItem[]; total: number }>("/api/parts/purchase");
  const [exporting, setExporting] = useState(false);
  return (
    <>
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <StatCard label="Mặt hàng cần mua" value={data ? data.items.length : "…"} tone={data?.items.length ? "amber" : "green"} icon={<ShoppingCart className="h-5 w-5" />} />
        <StatCard label="Thành tiền dự kiến" value={data ? money(data.total) : "…"} tone="slate" />
      </div>
      <Card className="mb-4 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <p className="flex-1 text-sm text-slate-600">Số đề xuất mua = gấp đôi mức tồn tối thiểu + số linh kiện trên máy sắp đến hạn thay − tồn kho hiện tại. Anh sửa lại số lượng trong file Excel trước khi trình duyệt.</p>
          <Button variant="secondary" loading={exporting} onClick={async () => { setExporting(true); try { await download("/api/parts/purchase/export", "de-xuat-mua-vat-tu.xlsx"); } catch (e) { toast.error((e as Error).message); } finally { setExporting(false); } }}>
            <FileSpreadsheet className="h-4 w-4" /> Xuất Excel đề xuất mua
          </Button>
        </div>
      </Card>
      <Card>
        {error ? <div className="p-4"><ErrorBox message={error} onRetry={reload} /></div> : loading && !data ? <Spinner /> : !data?.items.length ? <Empty text="Chưa có vật tư nào cần mua" /> : (
          <Table>
            <thead><tr><Th>Mã</Th><Th>Tên vật tư</Th><Th className="text-right">Tồn</Th><Th className="text-right">Tối thiểu</Th><Th className="text-right">Sắp phải thay</Th><Th className="text-right">Đề xuất mua</Th><Th className="text-right">Thành tiền</Th><Th>Lý do</Th></tr></thead>
            <tbody>
              {data.items.map((x) => (
                <tr key={x.id} className="hover:bg-slate-50">
                  <Td><Link className="font-medium text-brand-700 hover:underline" href={`/vat-tu/${x.id}`}>{x.code}</Link></Td>
                  <Td>{x.name}<div className="text-xs text-slate-400">{x.supplier}</div></Td>
                  <Td className="text-right">{num(x.onHand)} {x.unit}</Td>
                  <Td className="text-right text-slate-500">{num(x.minQuantity)}</Td>
                  <Td className="text-right">{x.dueQty ? num(x.dueQty) : "—"}</Td>
                  <Td className="whitespace-nowrap text-right font-semibold">{num(x.buy)} {x.unit}</Td>
                  <Td className="whitespace-nowrap text-right">{money(x.amount)}</Td>
                  <Td className="text-xs text-slate-600">{x.reason}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
