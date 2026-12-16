"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Save } from "lucide-react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/client";
import { useOptions } from "@/components/shared";
import { Button, Card, CardHeader, Field, Input, Select, Textarea } from "@/components/ui";
import { toDateInput } from "@/lib/format";

export type AssetFormValue = Record<string, string>;

const EMPTY: AssetFormValue = {
  code: "", name: "", categoryId: "", equipmentType: "", manufacturer: "", model: "", serialNumber: "", manufactureYear: "",
  commissionDate: "", purchaseDate: "", supplierId: "", originalCost: "", depreciationMonths: "", locationId: "", departmentId: "",
  responsibleUserId: "", power: "", specifications: "", maintenanceCycle: "", runningHours: "", operationCycles: "", note: "",
};

export function assetToForm(a: Record<string, unknown>): AssetFormValue {
  const v: AssetFormValue = { ...EMPTY };
  for (const k of Object.keys(EMPTY)) {
    const x = a[k];
    if (x == null) continue;
    v[k] = k.endsWith("Date") ? toDateInput(String(x)) : String(x);
  }
  return v;
}

export function AssetForm({ initial, id }: { initial?: AssetFormValue; id?: number }) {
  const router = useRouter();
  const opts = useOptions("categories,locations,departments,suppliers,users");
  const [v, setV] = useState<AssetFormValue>(initial ?? EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setV((s) => ({ ...s, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setErrors({});
    try {
      const r = await api<{ id: number }>(id ? `/api/assets/${id}` : "/api/assets", { method: id ? "PATCH" : "POST", json: v });
      toast.success(id ? "Đã lưu thay đổi" : "Đã thêm tài sản");
      router.push(`/tai-san/${r.id}`);
    } catch (err) {
      const e2 = err as ApiError;
      const det = e2.details as { field: string; message: string }[] | undefined;
      if (Array.isArray(det)) setErrors(Object.fromEntries(det.map((d) => [d.field, d.message])));
      toast.error(e2.message);
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Card>
        <CardHeader title="Thông tin chung" />
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Mã tài sản" required error={errors.code} hint="Ví dụ: MG-06 (không trùng)">
            <Input value={v.code} onChange={set("code")} required maxLength={30} />
          </Field>
          <Field label="Tên tài sản" required error={errors.name} className="lg:col-span-2">
            <Input value={v.name} onChange={set("name")} required maxLength={200} />
          </Field>
          <Field label="Nhóm tài sản" required error={errors.categoryId}>
            <Select value={v.categoryId} onChange={set("categoryId")} required>
              <option value="">— Chọn nhóm —</option>
              {opts.categories?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
          <Field label="Loại thiết bị" error={errors.equipmentType}>
            <Input value={v.equipmentType} onChange={set("equipmentType")} />
          </Field>
          <Field label="Hãng sản xuất" error={errors.manufacturer}>
            <Input value={v.manufacturer} onChange={set("manufacturer")} />
          </Field>
          <Field label="Model" error={errors.model}>
            <Input value={v.model} onChange={set("model")} />
          </Field>
          <Field label="Số serial" error={errors.serialNumber}>
            <Input value={v.serialNumber} onChange={set("serialNumber")} />
          </Field>
          <Field label="Năm sản xuất" error={errors.manufactureYear}>
            <Input type="number" inputMode="numeric" min={1950} max={2100} value={v.manufactureYear} onChange={set("manufactureYear")} />
          </Field>
          <Field label="Công suất" error={errors.power}>
            <Input value={v.power} onChange={set("power")} placeholder="Ví dụ: 11 kW" />
          </Field>
        </div>
      </Card>

      <Card>
        <CardHeader title="Mua sắm – khấu hao" />
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Ngày mua" error={errors.purchaseDate}>
            <Input type="date" value={v.purchaseDate} onChange={set("purchaseDate")} />
          </Field>
          <Field label="Ngày đưa vào sử dụng" error={errors.commissionDate}>
            <Input type="date" value={v.commissionDate} onChange={set("commissionDate")} />
          </Field>
          <Field label="Nhà cung cấp" error={errors.supplierId}>
            <Select value={v.supplierId} onChange={set("supplierId")}>
              <option value="">— Không chọn —</option>
              {opts.suppliers?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
          <Field label="Nguyên giá (đồng)" error={errors.originalCost}>
            <Input type="number" inputMode="numeric" min={0} step={1000} value={v.originalCost} onChange={set("originalCost")} />
          </Field>
          <Field label="Thời gian khấu hao (tháng)" error={errors.depreciationMonths}>
            <Input type="number" inputMode="numeric" min={0} value={v.depreciationMonths} onChange={set("depreciationMonths")} />
          </Field>
        </div>
      </Card>

      <Card>
        <CardHeader title="Sử dụng – vận hành" />
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Vị trí lắp đặt" error={errors.locationId}>
            <Select value={v.locationId} onChange={set("locationId")}>
              <option value="">— Không chọn —</option>
              {opts.locations?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
          <Field label="Bộ phận sử dụng" error={errors.departmentId}>
            <Select value={v.departmentId} onChange={set("departmentId")}>
              <option value="">— Không chọn —</option>
              {opts.departments?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
          <Field label="Người phụ trách" error={errors.responsibleUserId}>
            <Select value={v.responsibleUserId} onChange={set("responsibleUserId")}>
              <option value="">— Không chọn —</option>
              {opts.users?.map((u) => <option key={u.id} value={u.id}>{u.fullName} ({u.role.name})</option>)}
            </Select>
          </Field>
          <Field label="Chu kỳ bảo trì (mô tả)" error={errors.maintenanceCycle} hint="Lịch chi tiết đặt ở mục Kế hoạch bảo trì">
            <Input value={v.maintenanceCycle} onChange={set("maintenanceCycle")} placeholder="Ví dụ: Hằng tháng + 2.000 giờ chạy" />
          </Field>
          <Field label="Số giờ chạy hiện tại" error={errors.runningHours}>
            <Input type="number" inputMode="decimal" min={0} step="0.1" value={v.runningHours} onChange={set("runningHours")} />
          </Field>
          <Field label="Số mẻ / chu kỳ vận hành hiện tại" error={errors.operationCycles}>
            <Input type="number" inputMode="numeric" min={0} value={v.operationCycles} onChange={set("operationCycles")} />
          </Field>
          <Field label="Thông số kỹ thuật" error={errors.specifications} className="sm:col-span-2 lg:col-span-3">
            <Textarea rows={4} value={v.specifications} onChange={set("specifications")} placeholder={"Mỗi dòng một thông số, ví dụ:\nKhối lượng giặt: 100 kg/mẻ"} />
          </Field>
          <Field label="Ghi chú" error={errors.note} className="sm:col-span-2 lg:col-span-3">
            <Textarea rows={2} value={v.note} onChange={set("note")} />
          </Field>
        </div>
      </Card>
      <p className="text-sm text-slate-500">Hình ảnh và tài liệu kỹ thuật thêm ở trang hồ sơ sau khi lưu.</p>
      <div className="sticky bottom-16 z-10 flex justify-end gap-2 rounded-xl border border-slate-200 bg-white/95 p-3 shadow lg:bottom-2">
        <Button variant="secondary" onClick={() => router.back()}>
          Hủy
        </Button>
        <Button type="submit" loading={saving}>
          <Save className="h-4 w-4" /> Lưu
        </Button>
      </div>
    </form>
  );
}
