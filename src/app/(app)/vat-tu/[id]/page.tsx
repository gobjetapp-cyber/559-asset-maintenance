"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { AlertTriangle, ArrowDownToLine, ArrowUpFromLine, ClipboardCheck, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api, useFetch } from "@/lib/client";
import { useAuth } from "@/components/auth-provider";
import { Badge, Button, Card, CardHeader, Empty, ErrorBox, InfoRow, PageHeader, Spinner, StatCard } from "@/components/ui";
import { MoneyBarChart } from "@/components/charts";
import { money, num } from "@/lib/format";
import { PartFormDialog, StockDialog, type PartFull, type StockType } from "../part-dialogs";
import { TxnTable } from "../parts-page";
import { InstallDialog, InstallTable, daysText, type InstallList } from "@/components/installations";

type Txn = Parameters<typeof TxnTable>[0]["items"][number];
type Detail = {
  part: Omit<PartFull, "assets"> & {
    isLow: boolean;
    supplier: { id: number; name: string } | null;
    assets: { asset: { id: number; code: string; name: string } }[];
  };
  txns: Omit<Txn, "sparePart">[];
  monthly: { month: string; qty: number; amount: number }[];
};

/** 12 tháng gần nhất, tháng không xuất dùng vẫn hiện (bằng 0) để biểu đồ liền mạch */
function last12(monthly: Detail["monthly"]) {
  const byMonth = new Map(monthly.map((m) => [m.month, m]));
  const now = new Date();
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const m = byMonth.get(key);
    return { label: `T${d.getMonth() + 1}/${String(d.getFullYear()).slice(2)}`, amount: m?.amount ?? 0, qty: m?.qty ?? 0 };
  });
}

export default function PartDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { can } = useAuth();
  const { data, error, reload } = useFetch<Detail>(`/api/parts/${id}`);
  const groups = useFetch<{ groups: string[] }>(can("part.manage") ? "/api/parts?pageSize=1" : null);
  const [edit, setEdit] = useState(false);
  const [stock, setStock] = useState<StockType | null>(null);
  const inst = useFetch<InstallList>(`/api/installations?sparePartId=${id}&state=all`);
  const [installing, setInstalling] = useState(false);

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <Spinner />;
  const p = data.part;
  const txns: Txn[] = data.txns.map((t) => ({ ...t, sparePart: { id: p.id, code: p.code, name: p.name, unit: p.unit } }));
  const months = last12(data.monthly);
  const usedQty = months.reduce((s, m) => s + m.qty, 0);
  const usedAmount = months.reduce((s, m) => s + m.amount, 0);

  async function remove() {
    if (!confirm(`Xóa vật tư ${p.code}? Chỉ xóa được khi vật tư chưa có phiếu nhập/xuất nào.`)) return;
    try {
      await api(`/api/parts/${p.id}`, { method: "DELETE" });
      toast.success("Đã xóa vật tư");
      router.push("/vat-tu");
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <div>
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            {p.code} – {p.name}
            {!p.isActive && <Badge color="zinc">Ngừng dùng</Badge>}
            {p.isLow && <Badge color="red">Dưới mức tối thiểu</Badge>}
          </span>
        }
        sub={[p.groupName, p.storageLocation && `Kho: ${p.storageLocation}`, p.supplier?.name].filter(Boolean).join(" · ") || undefined}
        actions={
          <>
            {can("stock.in") && <Button onClick={() => setStock("IN")}><ArrowDownToLine className="h-4 w-4" /> Nhập kho</Button>}
            {can("stock.out") && (
              <Button variant="danger" disabled={Number(p.quantityOnHand) <= 0} onClick={() => setStock("OUT")}><ArrowUpFromLine className="h-4 w-4" /> Xuất kho</Button>
            )}
            {can("stock.adjust") && <Button variant="secondary" onClick={() => setStock("ADJUST")}><ClipboardCheck className="h-4 w-4" /> Kiểm kê</Button>}
            {can("part.manage") && <Button variant="secondary" onClick={() => setEdit(true)}><Pencil className="h-4 w-4" /> Sửa</Button>}
            {can("part.manage") && data.txns.length === 0 && (
              <Button variant="ghost" className="text-red-600" onClick={remove}><Trash2 className="h-4 w-4" /> Xóa</Button>
            )}
          </>
        }
      />

      {p.isLow && (
        <div className="mb-3 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          <AlertTriangle className="h-4 w-4" /> Tồn kho {num(p.quantityOnHand)} {p.unit}, bằng hoặc dưới mức tối thiểu {num(p.minQuantity)} {p.unit}. Nên đặt mua thêm.
        </div>
      )}

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Tồn kho hiện tại" value={`${num(p.quantityOnHand)} ${p.unit}`} tone={p.isLow ? "red" : "green"} sub={`Tối thiểu ${num(p.minQuantity)}`} />
        <StatCard label="Giá trị tồn" value={money(Number(p.quantityOnHand) * Number(p.unitPrice))} tone="blue" sub={`Đơn giá ${money(p.unitPrice)}`} />
        <StatCard label="Xuất dùng 12 tháng" value={`${num(usedQty)} ${p.unit}`} tone="amber" />
        <StatCard label="Chi phí xuất 12 tháng" value={money(usedAmount)} tone="slate" />
      </div>

      <div className="mb-4 grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader title="Thông tin vật tư" />
          <div className="p-4">
            <InfoRow label="Mã">{p.code}</InfoRow>
            <InfoRow label="Tên">{p.name}</InfoRow>
            <InfoRow label="Nhóm">{p.groupName}</InfoRow>
            <InfoRow label="Đơn vị tính">{p.unit}</InfoRow>
            <InfoRow label="Nhà cung cấp">{p.supplier?.name}</InfoRow>
            <InfoRow label="Vị trí kho">{p.storageLocation}</InfoRow>
            <InfoRow label="Theo dõi thời gian dùng">{p.trackLife ? "Có" : "Không"}</InfoRow>
            <InfoRow label="Ghi chú">{p.note}</InfoRow>
          </div>
        </Card>
        <Card>
          <CardHeader title={`Dùng cho máy (${p.assets.length})`} />
          {p.assets.length === 0 ? <Empty text="Chưa gắn với máy nào" /> : (
            <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto">
              {p.assets.map(({ asset }) => (
                <Link key={asset.id} href={`/tai-san/${asset.id}`} className="block px-4 py-2 text-sm hover:bg-slate-50">
                  <b className="text-brand-700">{asset.code}</b> {asset.name}
                </Link>
              ))}
            </div>
          )}
        </Card>
        <Card>
          <CardHeader title="Chi phí xuất dùng theo tháng" />
          <div className="p-3">
            <MoneyBarChart data={months} xKey="label" height={220} series={[{ key: "amount", name: "Chi phí xuất dùng" }]} />
          </div>
        </Card>
      </div>

      {(p.trackLife || !!inst.data?.items.length) && (
        <Card className="mb-4">
          <CardHeader
            title="Lắp trên máy và thời gian sử dụng"
            sub={[
              p.expectedLifeDays || p.expectedLifeHours ? `Tuổi thọ dự kiến: ${[p.expectedLifeDays && `${p.expectedLifeDays} ngày`, p.expectedLifeHours && `${num(p.expectedLifeHours, 0)} giờ chạy`].filter(Boolean).join(" hoặc ")}` : "Chưa khai tuổi thọ dự kiến (bấm Sửa để khai)",
              inst.data?.average.count ? `Thực tế trung bình: ${daysText(inst.data.average.days ?? 0)}${inst.data.average.hours != null ? `, ${num(inst.data.average.hours, 0)} giờ chạy` : ""} (${inst.data.average.count} lần thay)` : null,
            ].filter(Boolean).join(" · ")}
            action={can("stock.out") ? <Button size="sm" variant="secondary" onClick={() => setInstalling(true)}><Plus className="h-4 w-4" /> Ghi nhận đang lắp sẵn</Button> : undefined}
          />
          {!inst.data ? <Spinner /> : inst.data.items.length === 0 ? <Empty text="Chưa có lần lắp nào. Xuất kho cho máy sẽ tự ghi ngày lắp." /> : <InstallTable items={inst.data.items} showPart={false} onChanged={inst.reload} />}
        </Card>
      )}

      <Card>
        <CardHeader title="Lịch sử nhập – xuất" sub={data.txns.length >= 200 ? "200 phiếu gần nhất. Xem đầy đủ ở tab Lịch sử nhập – xuất." : undefined} />
        {txns.length === 0 ? <Empty text="Chưa có phiếu nhập/xuất" /> : <TxnTable items={txns} />}
      </Card>

      {edit && <PartFormDialog part={p} groups={groups.data?.groups ?? []} onClose={() => setEdit(false)} onDone={() => reload()} />}
      {stock && <StockDialog part={p} type={stock} onClose={() => setStock(null)} onDone={() => { reload(); inst.reload(); }} />}
      {installing && <InstallDialog partId={p.id} onClose={() => setInstalling(false)} onDone={inst.reload} />}
    </div>
  );
}
