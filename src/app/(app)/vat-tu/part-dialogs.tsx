"use client";
import { useState } from "react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/client";
import { useOptions } from "@/components/shared";
import { Button, Dialog, Field, Input, Select, Textarea } from "@/components/ui";
import { money, num } from "@/lib/format";
import { ReplaceOldCheck } from "@/components/installations";

export type PartLite = { id: number; code: string; name: string; unit: string; quantityOnHand: string; unitPrice: string; minQuantity: string; trackLife?: boolean };
export type PartFull = PartLite & { groupName: string | null; supplierId: number | null; storageLocation: string | null; note: string | null; isActive: boolean; trackLife: boolean; expectedLifeDays: number | null; expectedLifeHours: number | null; assets?: { asset: { id: number } }[] };

/** Thêm / sửa vật tư */
export function PartFormDialog({ part, groups, onClose, onDone }: { part: PartFull | null; groups: string[]; onClose: () => void; onDone: (id: number) => void }) {
  const opts = useOptions("suppliers,assets");
  const [v, setV] = useState({
    code: part?.code ?? "", name: part?.name ?? "", groupName: part?.groupName ?? "", unit: part?.unit ?? "Cái",
    minQuantity: part ? String(Number(part.minQuantity)) : "0", unitPrice: part ? String(Number(part.unitPrice)) : "0",
    supplierId: part?.supplierId ? String(part.supplierId) : "", storageLocation: part?.storageLocation ?? "", note: part?.note ?? "",
    isActive: part?.isActive ?? true, assetIds: part?.assets?.map((a) => a.asset.id) ?? ([] as number[]), openingQuantity: "",
    trackLife: part?.trackLife ?? false, expectedLifeDays: part?.expectedLifeDays ? String(part.expectedLifeDays) : "", expectedLifeHours: part?.expectedLifeHours ? String(part.expectedLifeHours) : "",
  });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof v, val: unknown) => setV((x) => ({ ...x, [k]: val }));
  async function save() {
    setBusy(true);
    setErrs({});
    try {
      const body = { ...v, supplierId: v.supplierId ? Number(v.supplierId) : null };
      const r = await api<{ id: number }>(part ? `/api/parts/${part.id}` : "/api/parts", { method: part ? "PATCH" : "POST", json: body });
      toast.success("Đã lưu vật tư");
      onClose();
      onDone(r.id);
    } catch (e) {
      if (e instanceof ApiError && Array.isArray(e.details)) setErrs(Object.fromEntries((e.details as { field: string; message: string }[]).map((d) => [d.field, d.message])));
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog wide open onClose={onClose} title={part ? `Sửa vật tư ${part.code}` : "Thêm vật tư – phụ tùng"} footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button loading={busy} onClick={save}>Lưu</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Mã vật tư" required error={errs.code}><Input value={v.code} onChange={(e) => set("code", e.target.value)} placeholder="Ví dụ: VT-VB6310" /></Field>
        <Field label="Tên vật tư" required error={errs.name}><Input value={v.name} onChange={(e) => set("name", e.target.value)} /></Field>
        <Field label="Nhóm" error={errs.groupName}>
          <Input list="part-groups" value={v.groupName} onChange={(e) => set("groupName", e.target.value)} placeholder="Ví dụ: Vòng bi, Điện, Dầu mỡ" />
          <datalist id="part-groups">{groups.map((g) => <option key={g} value={g} />)}</datalist>
        </Field>
        <Field label="Đơn vị tính" required error={errs.unit}><Input value={v.unit} onChange={(e) => set("unit", e.target.value)} /></Field>
        <Field label="Tồn tối thiểu" required hint="Tồn bằng hoặc dưới mức này sẽ cảnh báo" error={errs.minQuantity}><Input type="number" min={0} step="any" value={v.minQuantity} onChange={(e) => set("minQuantity", e.target.value)} /></Field>
        <Field label="Đơn giá (đồng)" required error={errs.unitPrice}><Input type="number" min={0} value={v.unitPrice} onChange={(e) => set("unitPrice", e.target.value)} /></Field>
        <Field label="Nhà cung cấp">
          <Select value={v.supplierId} onChange={(e) => set("supplierId", e.target.value)}>
            <option value="">— Không —</option>
            {opts.suppliers?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </Field>
        <Field label="Vị trí trong kho"><Input value={v.storageLocation} onChange={(e) => set("storageLocation", e.target.value)} placeholder="Ví dụ: Kệ C2" /></Field>
        {!part && <Field label="Tồn đầu kỳ" hint="Số lượng đang có khi bắt đầu dùng phần mềm" error={errs.openingQuantity}><Input type="number" min={0} step="any" value={v.openingQuantity} onChange={(e) => set("openingQuantity", e.target.value)} /></Field>}
        <Field label="Ghi chú" className={part ? "sm:col-span-2" : ""}><Input value={v.note} onChange={(e) => set("note", e.target.value)} /></Field>
        <div className="space-y-2 rounded-lg border border-slate-200 p-3 sm:col-span-2">
          <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={v.trackLife} onChange={(e) => set("trackLife", e.target.checked)} /> Linh kiện lắp vào máy: theo dõi thời gian sử dụng</label>
          <p className="text-xs text-slate-500">Chọn cho vòng bi, dây curoa, bạc đạn, phớt… Mỗi lần xuất kho cho máy sẽ ghi ngày lắp; lần thay sau tính ra cái cũ dùng được bao lâu. Không cần chọn cho dầu mỡ, vật tư tiêu hao.</p>
          {v.trackLife && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Tuổi thọ dự kiến (ngày)" hint="Để trống nếu chưa biết" error={errs.expectedLifeDays}><Input type="number" min={1} value={v.expectedLifeDays} onChange={(e) => set("expectedLifeDays", e.target.value)} placeholder="Ví dụ: 180" /></Field>
              <Field label="Tuổi thọ dự kiến (giờ chạy máy)" hint="Theo đồng hồ giờ chạy của máy" error={errs.expectedLifeHours}><Input type="number" min={1} value={v.expectedLifeHours} onChange={(e) => set("expectedLifeHours", e.target.value)} placeholder="Ví dụ: 4000" /></Field>
            </div>
          )}
        </div>
        <Field label="Dùng cho máy" className="sm:col-span-2" hint="Giữ Ctrl để chọn nhiều máy">
          <select multiple className="h-32 w-full rounded-lg border border-slate-300 p-1 text-sm" value={v.assetIds.map(String)}
            onChange={(e) => set("assetIds", Array.from(e.target.selectedOptions).map((o) => Number(o.value)))}>
            {opts.assets?.map((a) => <option key={a.id} value={a.id}>{a.code} – {a.name}</option>)}
          </select>
        </Field>
        {part && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v.isActive} onChange={(e) => set("isActive", e.target.checked)} /> Đang sử dụng</label>}
      </div>
    </Dialog>
  );
}

export type StockType = "IN" | "OUT" | "ADJUST";
const TITLE = { IN: "Nhập kho", OUT: "Xuất kho", ADJUST: "Kiểm kê – điều chỉnh tồn" };

/** Nhập / xuất / kiểm kê một vật tư */
export function StockDialog({ part, type, onClose, onDone }: { part: PartLite; type: StockType; onClose: () => void; onDone: () => void }) {
  const opts = useOptions("suppliers,assets");
  const [v, setV] = useState({ quantity: "", unitPrice: String(Number(part.unitPrice)), supplierId: "", updatePrice: true, assetId: "", note: "", actualQuantity: String(Number(part.quantityOnHand)), replaceOld: true });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof v, val: unknown) => setV((x) => ({ ...x, [k]: val }));
  const onHand = Number(part.quantityOnHand);
  const over = type === "OUT" && Number(v.quantity) > onHand;
  async function save() {
    setBusy(true);
    try {
      const body =
        type === "IN" ? { type, quantity: v.quantity, unitPrice: v.unitPrice, supplierId: v.supplierId ? Number(v.supplierId) : null, updatePrice: v.updatePrice, note: v.note }
          : type === "OUT" ? { type, quantity: v.quantity, assetId: v.assetId ? Number(v.assetId) : null, note: v.note, replaceOld: v.replaceOld }
            : { type, actualQuantity: v.actualQuantity, note: v.note };
      const r = await api<{ code: string }>(`/api/parts/${part.id}/stock`, { method: "POST", json: body });
      toast.success(`Đã ghi phiếu ${r.code}`);
      onClose();
      onDone();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open onClose={onClose} title={`${TITLE[type]}: ${part.code} – ${part.name}`}
      footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button variant={type === "OUT" ? "danger" : "primary"} loading={busy} disabled={over} onClick={save}>{TITLE[type]}</Button></>}>
      <p className="mb-3 text-sm text-slate-600">Tồn hiện tại: <b>{num(onHand)} {part.unit}</b> · Đơn giá {money(part.unitPrice)}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {type !== "ADJUST" ? (
          <Field label={`Số lượng (${part.unit})`} required error={over ? `Không đủ tồn (còn ${num(onHand)})` : undefined}>
            <Input type="number" min={0} step="any" autoFocus value={v.quantity} onChange={(e) => set("quantity", e.target.value)} />
          </Field>
        ) : (
          <Field label={`Tồn thực tế đếm được (${part.unit})`} required hint={`Chênh lệch: ${num(Number(v.actualQuantity) - onHand)}`}>
            <Input type="number" min={0} step="any" autoFocus value={v.actualQuantity} onChange={(e) => set("actualQuantity", e.target.value)} />
          </Field>
        )}
        {type === "IN" && (
          <>
            <Field label="Đơn giá nhập (đồng)"><Input type="number" min={0} value={v.unitPrice} onChange={(e) => set("unitPrice", e.target.value)} /></Field>
            <Field label="Nhà cung cấp">
              <Select value={v.supplierId} onChange={(e) => set("supplierId", e.target.value)}>
                <option value="">— Không —</option>
                {opts.suppliers?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
            </Field>
            <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={v.updatePrice} onChange={(e) => set("updatePrice", e.target.checked)} /> Cập nhật đơn giá mới</label>
          </>
        )}
        {type === "OUT" && (
          <Field label="Dùng cho máy" hint="Chọn máy để tính chi phí vật tư cho máy đó">
            <Select value={v.assetId} onChange={(e) => set("assetId", e.target.value)}>
              <option value="">— Dùng chung —</option>
              {opts.assets?.map((a) => <option key={a.id} value={a.id}>{a.code} – {a.name}</option>)}
            </Select>
          </Field>
        )}
        {type === "OUT" && part.trackLife && v.assetId && <div className="sm:col-span-2"><ReplaceOldCheck checked={v.replaceOld} onChange={(c) => set("replaceOld", c)} /></div>}
        <Field label={type === "IN" ? "Ghi chú (số hóa đơn…)" : type === "OUT" ? "Lý do / nơi dùng" : "Lý do điều chỉnh"} required={type !== "IN"} className="sm:col-span-2">
          <Textarea rows={2} value={v.note} onChange={(e) => set("note", e.target.value)} />
        </Field>
      </div>
      {type === "OUT" && <p className="mt-2 text-xs text-slate-500">Xuất cho sửa chữa / bảo trì nên làm ngay trong phiếu để tự tính vào chi phí phiếu đó.</p>}
    </Dialog>
  );
}
