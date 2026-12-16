"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { api, ApiError, useFetch } from "@/lib/client";
import { useAuth } from "@/components/auth-provider";
import { useOptions } from "@/components/shared";
import { ChecklistEditor, type ChecklistItemInput } from "@/components/checklist-editor";
import { Button, Card, CardHeader, Field, Input, Select, Textarea } from "@/components/ui";
import { FREQUENCY, type FrequencyKey } from "@/lib/labels";
import { toDateInput } from "@/lib/format";

export type PlanFormValue = {
  assetId: string; title: string; description: string; frequencyType: FrequencyKey; intervalValue: string; startDate: string; nextDueDate: string;
  lastDoneMeter: string; remindDaysBefore: string; assigneeId: string; estimatedMinutes: string; materialsNote: string; estimatedCost: string; note: string;
  checklist: ChecklistItemInput[];
};

type Template = { id: number; name: string; category: { id: number; name: string } | null; items: { content: string; standard: string | null; isRequired: boolean }[] };

export const emptyPlan = (assetId = ""): PlanFormValue => ({
  assetId, title: "", description: "", frequencyType: "MONTHLY", intervalValue: "1", startDate: toDateInput(new Date()), nextDueDate: "",
  lastDoneMeter: "", remindDaysBefore: "3", assigneeId: "", estimatedMinutes: "", materialsNote: "", estimatedCost: "", note: "", checklist: [],
});

export function PlanForm({ initial, planId, isNew }: { initial: PlanFormValue; planId?: number; isNew: boolean }) {
  const router = useRouter();
  const { can } = useAuth();
  const opts = useOptions("assets,users");
  const [v, setV] = useState<PlanFormValue>(initial);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const templates = useFetch<{ items: Template[] }>("/api/checklist-templates").data?.items ?? [];
  const set = <K extends keyof PlanFormValue>(k: K, val: PlanFormValue[K]) => setV((x) => ({ ...x, [k]: val }));
  const asset = opts.assets?.find((a) => String(a.id) === v.assetId);
  const meter = v.frequencyType === "RUNNING_HOURS" || v.frequencyType === "CYCLES";
  const techs = (opts.users ?? []).filter((u) => ["TECHNICIAN", "MANAGER", "ADMIN"].includes(u.role.code));

  // Gợi ý mẫu checklist theo nhóm máy khi chưa có mục nào
  const suggested = templates.filter((t) => !asset || !t.category || t.category.id === asset.categoryId);
  useEffect(() => {
    if (isNew && asset && v.checklist.length === 0) {
      const t = templates.find((x) => x.category?.id === asset.categoryId);
      if (t) applyTemplate(t, false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asset?.id, templates.length]);

  function applyTemplate(t: Template, notify = true) {
    setV((x) => ({ ...x, checklist: t.items.map((i) => ({ content: i.content, standard: i.standard ?? "", isRequired: i.isRequired })) }));
    if (notify) toast.success(`Đã chép ${t.items.length} mục từ mẫu “${t.name}”. Anh/chị sửa riêng cho máy này nếu cần.`);
  }

  async function submit(approveNow: boolean) {
    setErrs({});
    const body = {
      ...v,
      assetId: Number(v.assetId) || null,
      assigneeId: v.assigneeId ? Number(v.assigneeId) : null,
      checklist: v.checklist.filter((c) => c.content.trim()),
      approveNow,
    };
    setBusy(true);
    try {
      const r = await api<{ id: number }>(planId ? `/api/plans/${planId}` : "/api/plans", { method: planId ? "PATCH" : "POST", json: body });
      toast.success(planId ? "Đã lưu kế hoạch" : approveNow ? "Đã lập và duyệt kế hoạch" : "Đã lập kế hoạch, chờ duyệt");
      router.push(`/ke-hoach/${r.id}`);
    } catch (e) {
      if (e instanceof ApiError && Array.isArray(e.details))
        setErrs(Object.fromEntries((e.details as { field: string; message: string }[]).map((d) => [d.field, d.message])));
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Thiết bị" required error={errs.assetId} className="lg:col-span-1">
            <Select value={v.assetId} onChange={(e) => set("assetId", e.target.value)}>
              <option value="">— Chọn thiết bị —</option>
              {opts.assets?.map((a) => <option key={a.id} value={a.id}>{a.code} – {a.name}</option>)}
            </Select>
          </Field>
          <Field label="Nội dung bảo trì" required error={errs.title} className="lg:col-span-2">
            <Input value={v.title} onChange={(e) => set("title", e.target.value)} placeholder="Ví dụ: Bảo trì định kỳ hằng tháng máy giặt" />
          </Field>
          <Field label="Chu kỳ" required error={errs.frequencyType}>
            <Select value={v.frequencyType} onChange={(e) => set("frequencyType", e.target.value as FrequencyKey)}>
              {Object.entries(FREQUENCY).map(([k, x]) => <option key={k} value={k}>{x.label}</option>)}
            </Select>
          </Field>
          <Field label={`Mỗi bao nhiêu ${FREQUENCY[v.frequencyType].unit}`} required error={errs.intervalValue}
            hint={meter ? `Ví dụ: 500 = cứ chạy thêm 500 ${FREQUENCY[v.frequencyType].unit} thì bảo trì` : "Ví dụ: 1 = mỗi kỳ, 2 = cách một kỳ"}>
            <Input type="number" min={1} value={v.intervalValue} onChange={(e) => set("intervalValue", e.target.value)} />
          </Field>
          <Field label="Ngày bắt đầu áp dụng" required error={errs.startDate}>
            <Input type="date" value={v.startDate} onChange={(e) => set("startDate", e.target.value)} />
          </Field>
          {meter ? (
            <Field label={`Mốc ${FREQUENCY[v.frequencyType].unit} lần bảo trì gần nhất`} error={errs.lastDoneMeter} hint="Để trống = lấy số hiện tại của máy">
              <Input type="number" min={0} value={v.lastDoneMeter} onChange={(e) => set("lastDoneMeter", e.target.value)} />
            </Field>
          ) : (
            <Field label="Ngày bảo trì lần tới" error={errs.nextDueDate} hint="Để trống = bằng ngày bắt đầu">
              <Input type="date" value={v.nextDueDate} onChange={(e) => set("nextDueDate", e.target.value)} />
            </Field>
          )}
          <Field label="Báo trước (ngày)" required error={errs.remindDaysBefore}>
            <Input type="number" min={0} value={v.remindDaysBefore} onChange={(e) => set("remindDaysBefore", e.target.value)} />
          </Field>
          <Field label="Người phụ trách" error={errs.assigneeId}>
            <Select value={v.assigneeId} onChange={(e) => set("assigneeId", e.target.value)}>
              <option value="">— Chưa giao —</option>
              {techs.map((u) => <option key={u.id} value={u.id}>{u.fullName} ({u.role.name})</option>)}
            </Select>
          </Field>
          <Field label="Thời gian dự kiến (phút)" error={errs.estimatedMinutes}>
            <Input type="number" min={0} value={v.estimatedMinutes} onChange={(e) => set("estimatedMinutes", e.target.value)} />
          </Field>
          <Field label="Chi phí dự kiến (đồng)" error={errs.estimatedCost}>
            <Input type="number" min={0} value={v.estimatedCost} onChange={(e) => set("estimatedCost", e.target.value)} />
          </Field>
          <Field label="Vật tư cần chuẩn bị" className="sm:col-span-2" error={errs.materialsNote}>
            <Textarea rows={2} value={v.materialsNote} onChange={(e) => set("materialsNote", e.target.value)} placeholder="Ví dụ: Mỡ bò chịu nhiệt 0,2 kg; giẻ lau" />
          </Field>
          <Field label="Mô tả / hướng dẫn" className="sm:col-span-2 lg:col-span-3" error={errs.description}>
            <Textarea rows={2} value={v.description} onChange={(e) => set("description", e.target.value)} />
          </Field>
          <Field label="Ghi chú" className="sm:col-span-2 lg:col-span-3" error={errs.note}>
            <Input value={v.note} onChange={(e) => set("note", e.target.value)} />
          </Field>
        </div>
      </Card>
      <Card>
        <CardHeader
          title={`Danh sách kiểm tra (${v.checklist.length} mục)`}
          sub="Mục “Bắt buộc” phải kiểm xong mới hoàn thành được việc bảo trì"
          action={
            suggested.length > 0 && (
              <Select className="w-64" value="" onChange={(e) => { const t = templates.find((x) => x.id === Number(e.target.value)); if (t) applyTemplate(t); }}>
                <option value="">Chép từ mẫu…</option>
                {suggested.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.items.length} mục)</option>)}
              </Select>
            )
          }
        />
        <div className="p-4">
          <ChecklistEditor items={v.checklist} onChange={(c) => set("checklist", c)} />
        </div>
      </Card>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onClick={() => router.back()}>Hủy</Button>
        {isNew ? (
          <>
            <Button variant={can("plan.approve") ? "secondary" : "primary"} loading={busy} onClick={() => submit(false)}>Lưu (chờ duyệt)</Button>
            {can("plan.approve") && <Button loading={busy} onClick={() => submit(true)}>Lưu và duyệt luôn</Button>}
          </>
        ) : (
          <Button loading={busy} onClick={() => submit(false)}>Lưu thay đổi</Button>
        )}
      </div>
    </div>
  );
}
