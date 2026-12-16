"use client";
import { useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/client";
import { useOptions } from "./shared";
import { Button, Dialog, Field, Input, Select } from "./ui";
import { money, num } from "@/lib/format";
import { ReplaceOldCheck } from "./installations";

/** Hộp thoại xuất vật tư cho việc bảo trì / phiếu sửa chữa (không cho xuất quá tồn) */
export function MaterialDialog({ url, onClose, onDone }: { url: string; onClose: () => void; onDone: () => void }) {
  const opts = useOptions("spareParts");
  const [partId, setPartId] = useState("");
  const [qty, setQty] = useState("1");
  const [replaceOld, setReplaceOld] = useState(true);
  const [busy, setBusy] = useState(false);
  const part = opts.spareParts?.find((p) => String(p.id) === partId);
  const over = !!part && Number(qty) > Number(part.quantityOnHand);
  async function submit() {
    setBusy(true);
    try {
      await api(url, { method: "POST", json: { sparePartId: Number(partId), quantity: qty, replaceOld } });
      toast.success("Đã xuất kho");
      onClose();
      onDone();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open onClose={onClose} title="Xuất vật tư" footer={<><Button variant="secondary" onClick={onClose}>Đóng</Button><Button loading={busy} disabled={!partId || !(Number(qty) > 0) || over} onClick={submit}>Xuất kho</Button></>}>
      <div className="space-y-3">
        <Field label="Vật tư" required>
          <Select value={partId} onChange={(e) => setPartId(e.target.value)}>
            <option value="">— Chọn vật tư —</option>
            {opts.spareParts?.map((p) => (
              <option key={p.id} value={p.id} disabled={Number(p.quantityOnHand) <= 0}>{p.code} – {p.name} (tồn {num(p.quantityOnHand)} {p.unit})</option>
            ))}
          </Select>
        </Field>
        <Field label={`Số lượng${part ? ` (${part.unit})` : ""}`} required error={over ? `Không đủ tồn kho (còn ${num(part!.quantityOnHand)} ${part!.unit})` : undefined}>
          <Input type="number" min={0} step="any" value={qty} onChange={(e) => setQty(e.target.value)} />
        </Field>
        {part?.trackLife && <ReplaceOldCheck checked={replaceOld} onChange={setReplaceOld} />}
        {part && <p className="text-sm text-slate-500">Đơn giá {money(part.unitPrice)} · Thành tiền {money(Number(part.unitPrice) * (Number(qty) || 0))}</p>}
      </div>
    </Dialog>
  );
}

