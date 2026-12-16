"use client";
import Link from "next/link";
import { use, useState } from "react";
import { toast } from "sonner";
import { CalendarClock, Check, CircleSlash, Minus, Play, Trash2, X } from "lucide-react";
import { api, useFetch } from "@/lib/client";
import { useAuth } from "@/components/auth-provider";
import { Attachments, ReasonDialog, useOptions, type AttachmentItem } from "@/components/shared";
import { MaterialDialog } from "@/components/material-dialog";
import { Badge, Button, Card, CardHeader, Dialog, Empty, ErrorBox, Field, InfoRow, Input, PageHeader, Select, Spinner, StatusBadge, Textarea, cn } from "@/components/ui";
import { ASSET_STATUS, REPAIR_STATUS, TASK_STATUS, type FrequencyKey } from "@/lib/labels";
import { date, dateTime, minutesToText, money, num, toDateInput } from "@/lib/format";
import { cycleText } from "@/lib/schedule";

type Item = { id: number; content: string; standard: string | null; isRequired: boolean; result: "PENDING" | "PASS" | "FAIL" | "NA"; note: string | null };
type Task = {
  id: number; code: string; dueDate: string; status: string; startedAt: string | null; completedAt: string | null; skipReason: string | null; assigneeId: number | null;
  asset: { id: number; code: string; name: string; status: string; runningHours: string; operationCycles: number; location: { name: string } | null };
  plan: { id: number; code: string; title: string; description: string | null; frequencyType: FrequencyKey; intervalValue: number; estimatedMinutes: number | null; materialsNote: string | null; note: string | null };
  assignee: { id: number; fullName: string } | null;
  record: null | {
    result: string | null; summary: string | null; laborCost: string; outsourceCost: string; materialCost: string; durationMinutes: number | null; startedAt: string; finishedAt: string | null;
    exceptionReason: string | null; performedBy: { fullName: string } | null; exceptionBy: { fullName: string } | null; items: Item[];
  };
  materials: { id: number; quantity: string; unitPrice: string; totalCost: string; sparePart: { code: string; name: string; unit: string } }[];
};

const RESULT_BTNS = [
  { v: "PASS", label: "Đạt", icon: Check, on: "bg-emerald-600 text-white border-emerald-600" },
  { v: "FAIL", label: "Không đạt", icon: X, on: "bg-red-600 text-white border-red-600" },
  { v: "NA", label: "Bỏ qua", icon: Minus, on: "bg-slate-500 text-white border-slate-500" },
] as const;

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { can } = useAuth();
  const { data, error, reload, setData } = useFetch<{ task: Task; attachments: AttachmentItem[]; repair: { id: number; code: string; status: string } | null }>(`/api/tasks/${id}`);
  const [busy, setBusy] = useState(false);
  const [dlg, setDlg] = useState<null | "skip" | "resched" | "complete" | "material">(null);
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <Spinner />;
  const { task: t, attachments, repair } = data;
  const running = t.status === "IN_PROGRESS";
  const open = running || t.status === "PENDING";
  const items = t.record?.items ?? [];
  const done = items.filter((i) => i.result !== "PENDING").length;
  const missing = items.filter((i) => i.isRequired && i.result === "PENDING");
  const canExec = can("task.execute");

  async function start() {
    setBusy(true);
    try {
      await api(`/api/tasks/${id}/start`, { method: "POST" });
      toast.success("Đã bắt đầu. Kiểm từng mục bên dưới.");
      reload();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function setItem(it: Item, patch: Partial<Item>) {
    const next = { ...it, ...patch };
    // cập nhật ngay trên màn hình, lưu ngầm
    setData((d) => d && { ...d, task: { ...d.task, record: d.task.record && { ...d.task.record, items: d.task.record.items.map((x) => (x.id === it.id ? next : x)) } } });
    try {
      await api(`/api/tasks/${id}/items`, { method: "PATCH", json: { items: [{ id: it.id, result: next.result, note: next.note }] } });
    } catch (e) {
      toast.error("Chưa lưu được: " + (e as Error).message);
      reload();
    }
  }
  async function returnMat(mid: number) {
    if (!confirm("Trả lại kho vật tư này?")) return;
    try {
      await api(`/api/tasks/${id}/materials?materialId=${mid}`, { method: "DELETE" });
      toast.success("Đã trả lại kho");
      reload();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <div className="pb-24 sm:pb-0">
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-2">{t.asset.code} – {t.plan.title}</span>}
        sub={<>{t.code} · <StatusBadge map={TASK_STATUS} value={t.status} /> · Hạn {date(t.dueDate)} · <Link className="text-brand-700 hover:underline" href={`/ke-hoach/${t.plan.id}`}>Kế hoạch {t.plan.code}</Link></>}
        actions={
          open && (
            <>
              {can("plan.edit", "plan.approve") && <Button variant="secondary" onClick={() => setDlg("resched")}><CalendarClock className="h-4 w-4" /> Giao việc / dời hạn</Button>}
              {can("plan.approve", "task.exception") && <Button variant="secondary" onClick={() => setDlg("skip")}><CircleSlash className="h-4 w-4" /> Bỏ qua lần này</Button>}
            </>
          )
        }
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {t.status === "PENDING" && (
            <Card className="p-4">
              <p className="mb-3 text-sm text-slate-600">Bấm <b>Bắt đầu</b> khi đã đến máy. Máy sẽ chuyển sang “Đang bảo trì” và hiện danh sách kiểm tra.</p>
              {canExec ? <Button size="lg" className="w-full sm:w-auto" loading={busy} onClick={start}><Play className="h-5 w-5" /> Bắt đầu bảo trì</Button>
                : <p className="text-sm text-amber-700">Anh/chị không có quyền thực hiện bảo trì.</p>}
            </Card>
          )}
          {t.record && (
            <Card>
              <CardHeader
                title="Danh sách kiểm tra"
                sub={`Đã kiểm ${done}/${items.length} mục${missing.length ? ` · còn ${missing.length} mục bắt buộc` : ""}`}
                action={<div className="h-2 w-32 overflow-hidden rounded-full bg-slate-100 sm:w-48"><div className="h-full bg-emerald-500" style={{ width: `${items.length ? (done / items.length) * 100 : 0}%` }} /></div>}
              />
              {items.length === 0 ? <Empty text="Kế hoạch này không có mục kiểm tra" /> : (
                <ol className="divide-y divide-slate-100">
                  {items.map((it, i) => (
                    <li key={it.id} className="px-4 py-3">
                      <div className="flex gap-2">
                        <span className="w-6 shrink-0 pt-0.5 text-sm text-slate-400">{i + 1}.</span>
                        <div className="min-w-0 flex-1">
                          <div className="font-medium text-slate-800">{it.content} {it.isRequired && <Badge color="red" className="ml-1">Bắt buộc</Badge>}</div>
                          {it.standard && <div className="text-sm text-slate-500">{it.standard}</div>}
                          {running && canExec ? (
                            <>
                              <div className="mt-2 grid grid-cols-3 gap-2 sm:flex">
                                {RESULT_BTNS.map((b) => (
                                  <button key={b.v} onClick={() => setItem(it, { result: it.result === b.v ? "PENDING" : b.v })}
                                    className={cn("flex h-11 items-center justify-center gap-1 rounded-lg border text-sm font-medium sm:px-4", it.result === b.v ? b.on : "border-slate-300 bg-white text-slate-700")}>
                                    <b.icon className="h-4 w-4" />{b.label}
                                  </button>
                                ))}
                              </div>
                              {(it.result === "FAIL" || it.note) && (
                                <Input className="mt-2" placeholder="Ghi chú (bắt buộc nên ghi khi không đạt)" defaultValue={it.note ?? ""}
                                  onBlur={(e) => e.target.value !== (it.note ?? "") && setItem(it, { note: e.target.value })} />
                              )}
                            </>
                          ) : (
                            <div className="mt-1 text-sm">
                              <Badge color={it.result === "PASS" ? "green" : it.result === "FAIL" ? "red" : "slate"}>
                                {{ PASS: "Đạt", FAIL: "Không đạt", NA: "Không áp dụng", PENDING: "Chưa kiểm" }[it.result]}
                              </Badge>
                              {it.note && <span className="ml-2 text-slate-600">{it.note}</span>}
                            </div>
                          )}
                        </div>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </Card>
          )}
          {(running || t.materials.length > 0) && (
            <Card>
              <CardHeader title="Vật tư đã dùng" sub="Xuất kho ngay tại đây – tồn kho tự trừ"
                action={running && can("stock.out") && <Button size="sm" variant="secondary" onClick={() => setDlg("material")}>+ Xuất vật tư</Button>} />
              {t.materials.length === 0 ? <Empty text="Chưa dùng vật tư" /> : (
                <ul className="divide-y divide-slate-100 text-sm">
                  {t.materials.map((m) => (
                    <li key={m.id} className="flex items-center gap-2 px-4 py-2">
                      <div className="flex-1"><b>{m.sparePart.code}</b> {m.sparePart.name}<div className="text-xs text-slate-500">{num(m.quantity)} {m.sparePart.unit} × {money(m.unitPrice)}</div></div>
                      <div className="font-medium">{money(m.totalCost)}</div>
                      {running && can("stock.out") && <Button size="icon" variant="ghost" className="text-red-600" aria-label="Trả lại kho" onClick={() => returnMat(m.id)}><Trash2 className="h-4 w-4" /></Button>}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
          {t.status !== "PENDING" && (
            <Card className="p-4">
              <Attachments title="Ảnh / video bảo trì" entityType="MAINTENANCE" entityId={t.id} items={attachments} canEdit={running && canExec} onChange={reload} accept="image/*,video/*" capture />
            </Card>
          )}
        </div>
        <div className="space-y-4">
          <Card>
            <CardHeader title="Thông tin" />
            <div className="px-4 py-2">
              <InfoRow label="Thiết bị"><Link className="text-brand-700 hover:underline" href={`/tai-san/${t.asset.id}`}>{t.asset.code} – {t.asset.name}</Link></InfoRow>
              <InfoRow label="Tình trạng"><StatusBadge map={ASSET_STATUS} value={t.asset.status} /></InfoRow>
              <InfoRow label="Vị trí">{t.asset.location?.name ?? "—"}</InfoRow>
              <InfoRow label="Chu kỳ">{cycleText(t.plan.frequencyType, t.plan.intervalValue)}</InfoRow>
              <InfoRow label="Phụ trách">{t.assignee?.fullName ?? "Chưa giao"}</InfoRow>
              <InfoRow label="Dự kiến">{t.plan.estimatedMinutes ? `${t.plan.estimatedMinutes} phút` : "—"}</InfoRow>
              <InfoRow label="Giờ chạy / mẻ">{num(t.asset.runningHours, 0)} giờ · {num(t.asset.operationCycles, 0)} mẻ</InfoRow>
            </div>
            {(t.plan.materialsNote || t.plan.description) && (
              <div className="space-y-1 border-t border-slate-100 px-4 py-3 text-sm">
                {t.plan.materialsNote && <p><b>Chuẩn bị:</b> {t.plan.materialsNote}</p>}
                {t.plan.description && <p className="whitespace-pre-line"><b>Hướng dẫn:</b> {t.plan.description}</p>}
              </div>
            )}
          </Card>
          {t.record?.finishedAt && (
            <Card>
              <CardHeader title="Kết quả" />
              <div className="px-4 py-2">
                <InfoRow label="Kết quả">{t.record.result === "NEEDS_REPAIR" ? <Badge color="red">Cần sửa chữa</Badge> : <Badge color="green">Máy tốt</Badge>}</InfoRow>
                <InfoRow label="Người làm">{t.record.performedBy?.fullName ?? "—"}</InfoRow>
                <InfoRow label="Thời gian">{dateTime(t.record.startedAt)} → {dateTime(t.record.finishedAt)} ({minutesToText(t.record.durationMinutes)})</InfoRow>
                <InfoRow label="Vật tư">{money(t.record.materialCost)}</InfoRow>
                <InfoRow label="Nhân công">{money(t.record.laborCost)}</InfoRow>
                <InfoRow label="Thuê ngoài">{money(t.record.outsourceCost)}</InfoRow>
                {t.record.summary && <InfoRow label="Nhận xét">{t.record.summary}</InfoRow>}
                {t.record.exceptionReason && <InfoRow label="Ngoại lệ"><span className="text-amber-700">{t.record.exceptionReason} ({t.record.exceptionBy?.fullName})</span></InfoRow>}
                {repair && <InfoRow label="Phiếu sửa chữa"><Link className="text-brand-700 hover:underline" href={`/sua-chua/${repair.id}`}>{repair.code}</Link> <StatusBadge map={REPAIR_STATUS} value={repair.status} /></InfoRow>}
              </div>
            </Card>
          )}
          {t.skipReason && <Card className="p-4 text-sm text-slate-600"><b>Ghi chú:</b> {t.skipReason}</Card>}
        </div>
      </div>

      {running && canExec && (
        <div className="fixed inset-x-0 bottom-16 z-20 border-t border-slate-200 bg-white p-3 shadow-lg sm:static sm:mt-4 sm:border-0 sm:bg-transparent sm:p-0 sm:shadow-none lg:bottom-0">
          <Button size="lg" variant="success" className="w-full justify-center sm:w-auto" onClick={() => setDlg("complete")}>
            <Check className="h-5 w-5" /> Hoàn thành bảo trì {missing.length > 0 && `(còn ${missing.length} mục bắt buộc)`}
          </Button>
        </div>
      )}

      {dlg === "complete" && <CompleteDialog task={t} missing={missing} onClose={() => setDlg(null)} onDone={reload} />}
      {dlg === "material" && <MaterialDialog url={`/api/tasks/${id}/materials`} onClose={() => setDlg(null)} onDone={reload} />}
      {dlg === "resched" && <ReschedDialog task={t} onClose={() => setDlg(null)} onDone={reload} />}
      <ReasonDialog open={dlg === "skip"} title="Bỏ qua lần bảo trì này" label="Lý do bỏ qua" confirmText="Bỏ qua" danger onClose={() => setDlg(null)}
        onConfirm={async (reason) => {
          try {
            await api(`/api/tasks/${id}/skip`, { method: "POST", json: { reason } });
            toast.success("Đã bỏ qua. Hệ thống tạo lịch lần kế tiếp.");
            setDlg(null);
            reload();
          } catch (e) {
            toast.error((e as Error).message);
          }
        }}>
        <p className="mb-3 text-sm text-slate-600">Lần này được ghi “Bỏ qua” (tính vào tỷ lệ tuân thủ bảo trì) và hệ thống tạo lịch cho lần kế tiếp.</p>
      </ReasonDialog>
    </div>
  );
}

function CompleteDialog({ task, missing, onClose, onDone }: { task: Task; missing: Item[]; onClose: () => void; onDone: () => void }) {
  const { can } = useAuth();
  const fails = task.record?.items.filter((i) => i.result === "FAIL").length ?? 0;
  const [v, setV] = useState({ result: fails ? "NEEDS_REPAIR" : "GOOD", summary: "", laborCost: "", outsourceCost: "", meterHours: "", meterCycles: "", exceptionReason: "", createRepair: fails > 0 });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof v, val: string | boolean) => setV((x) => ({ ...x, [k]: val }));
  const blocked = missing.length > 0 && !can("task.exception");
  async function submit() {
    setBusy(true);
    try {
      const r = await api<{ repairId: number | null }>(`/api/tasks/${task.id}/complete`, { method: "POST", json: { ...v, exceptionReason: missing.length ? v.exceptionReason : "" } });
      toast.success(r.repairId ? "Đã hoàn thành và tạo phiếu sửa chữa" : "Đã hoàn thành. Hệ thống tự lên lịch lần tiếp theo.");
      onClose();
      onDone();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open onClose={onClose} title="Hoàn thành bảo trì" footer={<><Button variant="secondary" onClick={onClose}>Đóng</Button><Button variant="success" loading={busy} disabled={blocked || (missing.length > 0 && !v.exceptionReason.trim())} onClick={submit}>Xác nhận hoàn thành</Button></>}>
      <div className="space-y-3">
        {missing.length > 0 && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            Còn <b>{missing.length}</b> mục bắt buộc chưa kiểm: {missing.map((m) => m.content).join(", ")}.
            {blocked ? <div className="mt-1 font-medium">Hãy kiểm đủ các mục này. Chỉ quản lý mới được cho hoàn thành ngoại lệ.</div> : (
              <Field label="Lý do hoàn thành ngoại lệ (quản lý)" required className="mt-2">
                <Textarea rows={2} value={v.exceptionReason} onChange={(e) => set("exceptionReason", e.target.value)} />
              </Field>
            )}
          </div>
        )}
        <Field label="Kết quả" required>
          <Select value={v.result} onChange={(e) => set("result", e.target.value)}>
            <option value="GOOD">Máy tốt, hoạt động bình thường</option>
            <option value="NEEDS_REPAIR">Phát hiện hư hỏng, cần sửa chữa</option>
          </Select>
        </Field>
        {v.result === "NEEDS_REPAIR" && (
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v.createRepair} onChange={(e) => set("createRepair", e.target.checked)} /> Tạo phiếu sửa chữa ngay</label>
        )}
        <Field label="Nhận xét"><Textarea rows={2} value={v.summary} onChange={(e) => set("summary", e.target.value)} placeholder={fails ? `${fails} mục không đạt…` : ""} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Số giờ chạy hiện tại" hint={`Đang ghi: ${num(task.asset.runningHours, 0)}`}><Input type="number" min={0} value={v.meterHours} onChange={(e) => set("meterHours", e.target.value)} /></Field>
          <Field label="Số mẻ hiện tại" hint={`Đang ghi: ${num(task.asset.operationCycles, 0)}`}><Input type="number" min={0} value={v.meterCycles} onChange={(e) => set("meterCycles", e.target.value)} /></Field>
          <Field label="Nhân công (đồng)" hint="Để trống = tự tính theo giờ làm"><Input type="number" min={0} value={v.laborCost} onChange={(e) => set("laborCost", e.target.value)} /></Field>
          <Field label="Thuê ngoài (đồng)"><Input type="number" min={0} value={v.outsourceCost} onChange={(e) => set("outsourceCost", e.target.value)} /></Field>
        </div>
      </div>
    </Dialog>
  );
}

function ReschedDialog({ task, onClose, onDone }: { task: Task; onClose: () => void; onDone: () => void }) {
  const opts = useOptions("users");
  const [v, setV] = useState({ assigneeId: task.assigneeId ? String(task.assigneeId) : "", dueDate: toDateInput(task.dueDate) });
  const [busy, setBusy] = useState(false);
  async function submit() {
    setBusy(true);
    try {
      await api(`/api/tasks/${task.id}`, { method: "PATCH", json: { assigneeId: v.assigneeId ? Number(v.assigneeId) : null, dueDate: v.dueDate } });
      toast.success("Đã cập nhật");
      onClose();
      onDone();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open onClose={onClose} title="Giao việc / dời hạn" footer={<><Button variant="secondary" onClick={onClose}>Đóng</Button><Button loading={busy} onClick={submit}>Lưu</Button></>}>
      <div className="space-y-3">
        <Field label="Người thực hiện">
          <Select value={v.assigneeId} onChange={(e) => setV({ ...v, assigneeId: e.target.value })}>
            <option value="">— Chưa giao —</option>
            {opts.users?.filter((u) => u.role.code !== "OPERATOR").map((u) => <option key={u.id} value={u.id}>{u.fullName} ({u.role.name})</option>)}
          </Select>
        </Field>
        <Field label="Ngày hạn" required><Input type="date" value={v.dueDate} onChange={(e) => setV({ ...v, dueDate: e.target.value })} /></Field>
      </div>
    </Dialog>
  );
}
