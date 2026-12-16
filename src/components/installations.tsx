"use client";
import Link from "next/link";
import { useState } from "react";
import { Plus, Trash2, Wrench } from "lucide-react";
import { toast } from "sonner";
import { api, useFetch } from "@/lib/client";
import { useAuth } from "./auth-provider";
import { useOptions } from "./shared";
import { Badge, Button, Card, CardHeader, Dialog, Empty, Field, Input, Select, Spinner, Table, Td, Th } from "./ui";
import { date, num, toDateTimeInput } from "@/lib/format";

export type Installation = {
  id: number;
  quantity: number;
  installedAt: string;
  removedAt: string | null;
  removeReason: string | null;
  note: string | null;
  manual: boolean;
  repairRequestId: number | null;
  maintenanceTaskId: number | null;
  sparePart: { id: number; code: string; name: string; unit: string; expectedLifeDays: number | null; expectedLifeHours: number | null };
  asset: { id: number; code: string; name: string };
  days: number;
  hours: number | null;
  pct: number | null;
  state: "OK" | "SOON" | "OVER" | null;
  daysLeft: number | null;
  hoursLeft: number | null;
};

export type InstallList = { items: Installation[]; openCount: number; dueCount: number; average: { days: number | null; hours: number | null; count: number } };

const today = () => toDateTimeInput(new Date()).slice(0, 10);

/** Số ngày ra chữ dễ đọc: 400 ngày → "400 ngày (≈ 13 tháng)" */
export function daysText(d: number) {
  if (d < 60) return `${d} ngày`;
  const m = Math.round(d / 30.4);
  return m < 24 ? `${d} ngày (≈ ${m} tháng)` : `${d} ngày (≈ ${num(d / 365, 1)} năm)`;
}

export function LifeBadge({ i }: { i: Installation }) {
  if (i.removedAt) return <Badge color="zinc">Đã tháo</Badge>;
  if (i.state === "OVER") return <Badge color="red">Quá tuổi thọ</Badge>;
  if (i.state === "SOON") return <Badge color="amber">Sắp đến hạn thay</Badge>;
  if (i.state === "OK") return <Badge color="green">Còn tốt</Badge>;
  return <Badge color="blue">Đang lắp</Badge>;
}

function lifeLeft(i: Installation) {
  if (i.removedAt) return null;
  const parts: string[] = [];
  if (i.daysLeft != null) parts.push(i.daysLeft >= 0 ? `còn ${i.daysLeft} ngày` : `quá ${-i.daysLeft} ngày`);
  if (i.hoursLeft != null) parts.push(i.hoursLeft >= 0 ? `còn ${num(i.hoursLeft, 0)} giờ` : `quá ${num(-i.hoursLeft, 0)} giờ`);
  return parts.join(", ") || null;
}

/** Bảng các lần lắp linh kiện trên máy */
export function InstallTable({ items, showAsset = true, showPart = true, onChanged }: { items: Installation[]; showAsset?: boolean; showPart?: boolean; onChanged: () => void }) {
  const { can } = useAuth();
  const [removing, setRemoving] = useState<Installation | null>(null);
  async function del(i: Installation) {
    if (!confirm(`Xóa dòng ghi nhận ${i.sparePart.code} trên máy ${i.asset.code}? Chỉ dùng khi ghi nhầm.`)) return;
    try {
      await api(`/api/installations/${i.id}`, { method: "DELETE" });
      toast.success("Đã xóa");
      onChanged();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  return (
    <>
      <Table>
        <thead>
          <tr>
            {showAsset && <Th>Máy</Th>}
            {showPart && <Th>Linh kiện</Th>}
            <Th className="text-right">SL</Th>
            <Th>Ngày lắp</Th>
            <Th>Ngày tháo</Th>
            <Th>Đã dùng</Th>
            <Th>Tình trạng</Th>
            <Th />
          </tr>
        </thead>
        <tbody>
          {items.map((i) => (
            <tr key={i.id} className={i.state === "OVER" && !i.removedAt ? "bg-red-50/40" : "hover:bg-slate-50"}>
              {showAsset && <Td><Link className="font-medium text-brand-700 hover:underline" href={`/tai-san/${i.asset.id}`}>{i.asset.code}</Link><div className="text-xs text-slate-500">{i.asset.name}</div></Td>}
              {showPart && <Td><Link className="hover:underline" href={`/vat-tu/${i.sparePart.id}`}><b>{i.sparePart.code}</b> {i.sparePart.name}</Link></Td>}
              <Td className="text-right">{num(i.quantity)}</Td>
              <Td className="whitespace-nowrap">{date(i.installedAt)}{i.manual && <div className="text-xs text-slate-400">lắp sẵn</div>}</Td>
              <Td className="whitespace-nowrap">{i.removedAt ? date(i.removedAt) : "—"}</Td>
              <Td className="whitespace-nowrap">
                {daysText(i.days)}
                {i.hours != null && <div className="text-xs text-slate-500">{num(i.hours, 0)} giờ chạy</div>}
              </Td>
              <Td>
                <LifeBadge i={i} />
                {i.pct != null && !i.removedAt && <div className="mt-0.5 text-xs text-slate-500">{i.pct}% tuổi thọ{lifeLeft(i) ? ` · ${lifeLeft(i)}` : ""}</div>}
                {i.removeReason && <div className="mt-0.5 text-xs text-slate-500">{i.removeReason}</div>}
              </Td>
              <Td className="whitespace-nowrap text-right">
                {!i.removedAt && can("stock.out") && <Button size="sm" variant="ghost" onClick={() => setRemoving(i)}><Wrench className="h-4 w-4" /> Tháo ra</Button>}
                {i.manual && can("part.manage") && <Button size="sm" variant="ghost" className="text-red-600" title="Xóa dòng ghi nhầm" onClick={() => del(i)}><Trash2 className="h-4 w-4" /></Button>}
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
      {removing && <RemoveDialog i={removing} onClose={() => setRemoving(null)} onDone={onChanged} />}
    </>
  );
}

function RemoveDialog({ i, onClose, onDone }: { i: Installation; onClose: () => void; onDone: () => void }) {
  const [v, setV] = useState({ removedAt: today(), quantity: String(i.quantity), reason: "" });
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try {
      await api(`/api/installations/${i.id}/remove`, { method: "POST", json: v });
      toast.success("Đã ghi tháo linh kiện");
      onClose();
      onDone();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open onClose={onClose} title={`Tháo ${i.sparePart.code} khỏi máy ${i.asset.code}`}
      footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button loading={busy} onClick={save}>Ghi tháo ra</Button></>}>
      <p className="mb-3 text-sm text-slate-600">Lắp ngày {date(i.installedAt)}. Khi lắp cái mới bằng phiếu xuất kho thì phần mềm tự ghi tháo cái cũ, không cần làm bước này.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Ngày tháo" required><Input type="date" max={today()} value={v.removedAt} onChange={(e) => setV({ ...v, removedAt: e.target.value })} /></Field>
        <Field label={`Số lượng tháo (${i.sparePart.unit})`} required><Input type="number" min={0} max={i.quantity} step="any" value={v.quantity} onChange={(e) => setV({ ...v, quantity: e.target.value })} /></Field>
        <Field label="Lý do tháo" required className="sm:col-span-2"><Input value={v.reason} placeholder="Ví dụ: hỏng, bỏ không dùng, chuyển sang máy khác" onChange={(e) => setV({ ...v, reason: e.target.value })} /></Field>
      </div>
    </Dialog>
  );
}

/** Ghi nhận linh kiện đang lắp sẵn trên máy (lắp từ trước khi dùng phần mềm, không trừ kho) */
export function InstallDialog({ partId, assetId, onClose, onDone }: { partId?: number; assetId?: number; onClose: () => void; onDone: () => void }) {
  const opts = useOptions("spareParts,assets");
  const [v, setV] = useState({ sparePartId: partId ? String(partId) : "", assetId: assetId ? String(assetId) : "", quantity: "1", installedAt: today(), note: "" });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof v, val: string) => setV((x) => ({ ...x, [k]: val }));
  async function save() {
    setBusy(true);
    try {
      await api("/api/installations", { method: "POST", json: v });
      toast.success("Đã ghi nhận linh kiện đang lắp");
      onClose();
      onDone();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open onClose={onClose} title="Ghi nhận linh kiện đang lắp trên máy"
      footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button loading={busy} onClick={save}>Lưu</Button></>}>
      <p className="mb-3 text-sm text-slate-600">Dùng cho linh kiện đã lắp từ trước, không trừ kho. Lần thay sau xuất kho cho máy này, phần mềm sẽ tính ra linh kiện này dùng được bao lâu.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {!partId && (
          <Field label="Linh kiện" required className="sm:col-span-2">
            <Select value={v.sparePartId} onChange={(e) => set("sparePartId", e.target.value)}>
              <option value="">— Chọn linh kiện —</option>
              {opts.spareParts?.map((p) => <option key={p.id} value={p.id}>{p.code} – {p.name}</option>)}
            </Select>
          </Field>
        )}
        {!assetId && (
          <Field label="Máy" required className="sm:col-span-2">
            <Select value={v.assetId} onChange={(e) => set("assetId", e.target.value)}>
              <option value="">— Chọn máy —</option>
              {opts.assets?.map((a) => <option key={a.id} value={a.id}>{a.code} – {a.name}</option>)}
            </Select>
          </Field>
        )}
        <Field label="Ngày lắp" required hint="Không nhớ chính xác thì ghi ngày gần đúng"><Input type="date" max={today()} value={v.installedAt} onChange={(e) => set("installedAt", e.target.value)} /></Field>
        <Field label="Số lượng" required><Input type="number" min={0} step="any" value={v.quantity} onChange={(e) => set("quantity", e.target.value)} /></Field>
        <Field label="Ghi chú" className="sm:col-span-2"><Input value={v.note} onChange={(e) => set("note", e.target.value)} /></Field>
      </div>
    </Dialog>
  );
}

/** Ô chọn "thay cho cái cũ" khi xuất linh kiện cho máy */
export function ReplaceOldCheck({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-start gap-2 rounded-lg bg-blue-50 p-2 text-sm text-blue-900">
      <input type="checkbox" className="mt-0.5" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>Thay cho linh kiện cũ đang lắp trên máy (ghi ngày tháo cái cũ, tính ra cái cũ dùng được bao lâu). Bỏ chọn nếu chỉ lắp thêm.</span>
    </label>
  );
}

/** Thẻ "Linh kiện trên máy" cho trang chi tiết máy */
export function AssetInstallCard({ assetId }: { assetId: number }) {
  const { can } = useAuth();
  const { data, reload } = useFetch<InstallList>(`/api/installations?assetId=${assetId}&state=all`);
  const [adding, setAdding] = useState(false);
  return (
    <Card className="mb-4">
      <CardHeader
        title="Linh kiện trên máy và thời gian sử dụng"
        sub={data ? `${data.openCount} linh kiện đang lắp${data.dueCount ? `, ${data.dueCount} cái sắp đến hạn thay` : ""}` : undefined}
        action={can("stock.out") ? <Button size="sm" variant="secondary" onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> Ghi nhận đang lắp sẵn</Button> : undefined}
      />
      {!data ? <Spinner /> : data.items.length === 0 ? <Empty text="Chưa ghi linh kiện nào trên máy này" /> : <InstallTable items={data.items} showAsset={false} onChanged={reload} />}
      {adding && <InstallDialog assetId={assetId} onClose={() => setAdding(false)} onDone={reload} />}
    </Card>
  );
}
