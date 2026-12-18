"use client";
import Link from "next/link";
import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, CheckCircle2, Clock, Hand, PackageSearch, Pencil, Play, Printer, Trash2, Wrench, XCircle } from "lucide-react";
import { api, useFetch } from "@/lib/client";
import { useAuth } from "@/components/auth-provider";
import { Attachments, ReasonDialog, useOptions, type AttachmentItem } from "@/components/shared";
import { MaterialDialog } from "@/components/material-dialog";
import { Badge, Button, Card, CardHeader, Dialog, Empty, ErrorBox, Field, InfoRow, Input, PageHeader, Select, Spinner, StatusBadge, Textarea, cn } from "@/components/ui";
import { ASSET_STATUS, COST_CATEGORY, FAILURE_CAUSE, PRIORITY, REPAIR_STATUS, SEVERITY, labelOf } from "@/lib/labels";
import { dateTime, minutesToText, money, num, toDateTimeInput } from "@/lib/format";

type R = {
  id: number; code: string; status: string; severity: string; priority: string; detectedAt: string; description: string; machineStopped: boolean; receivedAt: string | null; cancelReason: string | null;
  reporterId: number | null; technicianId: number | null; maintenanceTaskId: number | null; previousRepairs: number;
  asset: { id: number; code: string; name: string; status: string; category: { name: string }; location: { name: string } | null };
  reporter: { id: number; fullName: string } | null; receiver: { fullName: string } | null; technician: { id: number; fullName: string } | null; department: { name: string } | null;
  record: null | {
    causeCategory: string | null; cause: string | null; solution: string | null; startedAt: string | null; finishedAt: string | null; laborCost: string; outsourceCost: string; materialCost: string;
    downtimeMinutes: number | null; repairMinutes: number | null; acceptancePassed: boolean | null; acceptanceNote: string | null; acceptedAt: string | null; acceptedBy: { fullName: string } | null;
  };
  statusHistory: { id: number; fromStatus: string | null; toStatus: string; note: string | null; changedAt: string; changedBy: { fullName: string } | null }[];
  materials: { id: number; quantity: string; unitPrice: string; totalCost: string; sparePart: { code: string; name: string; unit: string } }[];
  costs: { id: number; category: string; amount: string; description: string | null }[];
  attachments: AttachmentItem[];
};

const STEPS = ["WAITING_ACCEPT", "IN_PROGRESS", "WAITING_ACCEPTANCE", "COMPLETED"] as const;
const STEP_LABEL = { WAITING_ACCEPT: "Báo hỏng", IN_PROGRESS: "Đang sửa", WAITING_ACCEPTANCE: "Nghiệm thu", COMPLETED: "Hoàn thành" };

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { can, me } = useAuth();
  const { data: r, error, reload } = useFetch<R>(`/api/repairs/${id}`);
  const [dlg, setDlg] = useState<null | "accept" | "edit" | "material" | "wait" | "reject" | "cancel" | "approve" | "delete">(null);
  const [busy, setBusy] = useState(false);
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!r) return <Spinner />;
  const st = r.status;
  const working = st === "IN_PROGRESS" || st === "WAITING_PARTS";
  const closed = st === "COMPLETED" || st === "CANCELLED";
  const stepIdx = st === "NEW" ? 0 : st === "WAITING_PARTS" ? 1 : STEPS.indexOf(st as (typeof STEPS)[number]);
  const canCancel = !closed && st !== "WAITING_ACCEPTANCE" && (can("repair.cancel") || (r.reporterId === me.id && (st === "WAITING_ACCEPT" || st === "NEW")));
  const rec = r.record;
  const total = rec ? Number(rec.laborCost) + Number(rec.materialCost) + Number(rec.outsourceCost) : 0;
  const matTotal = r.materials.reduce((s, m) => s + Number(m.totalCost), 0);

  async function act(action: string, extra: Record<string, unknown> = {}) {
    setBusy(true);
    try {
      await api(`/api/repairs/${id}/action`, { method: "POST", json: { action, ...extra } });
      toast.success("Đã cập nhật phiếu");
      setDlg(null);
      reload();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function returnMat(mid: number) {
    if (!confirm("Trả lại kho vật tư này?")) return;
    try {
      await api(`/api/repairs/${id}/materials?materialId=${mid}`, { method: "DELETE" });
      toast.success("Đã trả lại kho");
      reload();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <div className="pb-4">
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-2">Phiếu {r.code} <StatusBadge map={REPAIR_STATUS} value={st} /> <StatusBadge map={SEVERITY} value={r.severity} /></span>}
        sub={<><Link className="text-brand-700 hover:underline" href={`/tai-san/${r.asset.id}`}>{r.asset.code} – {r.asset.name}</Link> · {r.asset.category.name}{r.asset.location ? ` · ${r.asset.location.name}` : ""}</>}
        actions={
          <>
            {(st === "WAITING_ACCEPT" || st === "NEW") && can("repair.accept") && <Button onClick={() => setDlg("accept")}><Hand className="h-4 w-4" /> Tiếp nhận</Button>}
            {working && can("repair.update") && <Button variant="secondary" onClick={() => setDlg("edit")}><Pencil className="h-4 w-4" /> Ghi kết quả sửa</Button>}
            {st === "IN_PROGRESS" && can("repair.update") && <Button variant="secondary" onClick={() => setDlg("wait")}><PackageSearch className="h-4 w-4" /> Chờ vật tư</Button>}
            {st === "WAITING_PARTS" && can("repair.update") && <Button loading={busy} onClick={() => act("resume")}><Play className="h-4 w-4" /> Tiếp tục sửa</Button>}
            {st === "IN_PROGRESS" && can("repair.update") && <Button variant="success" loading={busy} onClick={() => act("finish")}><Check className="h-4 w-4" /> Đã sửa xong</Button>}
            {st === "WAITING_ACCEPTANCE" && can("repair.approve") && (
              <>
                <Button variant="success" onClick={() => setDlg("approve")}><CheckCircle2 className="h-4 w-4" /> Nghiệm thu đạt</Button>
                <Button variant="secondary" className="text-red-600" onClick={() => setDlg("reject")}><XCircle className="h-4 w-4" /> Không đạt</Button>
              </>
            )}
            {canCancel && <Button variant="secondary" className="text-red-600" onClick={() => setDlg("cancel")}>Hủy phiếu</Button>}
            <Button variant="ghost" onClick={() => window.print()}><Printer className="h-4 w-4" /> In</Button>
            {me.roleCode === "ADMIN" && <Button variant="ghost" className="text-red-600" onClick={() => setDlg("delete")}><Trash2 className="h-4 w-4" /> Xóa phiếu</Button>}
          </>
        }
      />

      {st !== "CANCELLED" && (
        <Card className="no-print mb-4 px-4 py-3">
          <ol className="flex items-center">
            {STEPS.map((s, i) => (
              <li key={s} className="flex flex-1 items-center last:flex-none">
                <div className="flex flex-col items-center">
                  <div className={cn("flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold", i < stepIdx || st === "COMPLETED" ? "bg-emerald-500 text-white" : i === stepIdx ? "bg-brand-600 text-white" : "bg-slate-200 text-slate-500")}>
                    {i < stepIdx || st === "COMPLETED" ? <Check className="h-4 w-4" /> : i + 1}
                  </div>
                  <span className="mt-1 whitespace-nowrap text-xs text-slate-600">{STEP_LABEL[s]}{s === "IN_PROGRESS" && st === "WAITING_PARTS" ? " (chờ vật tư)" : ""}</span>
                </div>
                {i < STEPS.length - 1 && <div className={cn("mx-2 mb-5 h-0.5 flex-1", i < stepIdx ? "bg-emerald-400" : "bg-slate-200")} />}
              </li>
            ))}
          </ol>
        </Card>
      )}
      {st === "CANCELLED" && r.cancelReason && <div className="mb-4 rounded-lg border border-slate-300 bg-slate-50 p-3 text-sm">Phiếu đã hủy: {r.cancelReason}</div>}
      {st === "WAITING_ACCEPTANCE" && !can("repair.approve") && <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">Đã sửa xong, đang chờ quản lý nghiệm thu.</div>}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader title="Sự cố" />
            <div className="p-4">
              <p className="whitespace-pre-line text-slate-800">{r.description}</p>
              <div className="mt-3 grid gap-x-6 sm:grid-cols-2">
                <div>
                  <InfoRow label="Phát hiện lúc">{dateTime(r.detectedAt)}</InfoRow>
                  <InfoRow label="Người báo">{r.reporter?.fullName ?? "—"}{r.department ? ` · ${r.department.name}` : ""}</InfoRow>
                  <InfoRow label="Máy phải dừng">{r.machineStopped ? <Badge color="red">Có</Badge> : <Badge color="green">Không – vẫn chạy</Badge>}</InfoRow>
                </div>
                <div>
                  <InfoRow label="Ưu tiên"><StatusBadge map={PRIORITY} value={r.priority} /></InfoRow>
                  <InfoRow label="Tiếp nhận">{r.receiver ? `${r.receiver.fullName} · ${dateTime(r.receivedAt)}` : "Chưa"}</InfoRow>
                  <InfoRow label="Kỹ thuật phụ trách">{r.technician?.fullName ?? "—"}</InfoRow>
                </div>
              </div>
              {r.maintenanceTaskId && <p className="mt-2 text-sm">Phát sinh từ <Link className="text-brand-700 hover:underline" href={`/viec-bao-tri/${r.maintenanceTaskId}`}>việc bảo trì định kỳ</Link>.</p>}
            </div>
          </Card>
          <Card>
            <CardHeader title="Kết quả sửa chữa" action={working && can("repair.update") && <Button size="sm" variant="secondary" onClick={() => setDlg("edit")}><Pencil className="h-4 w-4" /> Sửa</Button>} />
            {!rec || (!rec.cause && !rec.solution && !rec.startedAt) ? <Empty text="Chưa ghi nhận" /> : (
              <div className="grid gap-x-6 p-4 sm:grid-cols-2">
                <div>
                  <InfoRow label="Nhóm nguyên nhân">{rec.causeCategory ? labelOf(FAILURE_CAUSE, rec.causeCategory) : "—"}</InfoRow>
                  <InfoRow label="Nguyên nhân">{rec.cause ?? "—"}</InfoRow>
                  <InfoRow label="Cách xử lý">{rec.solution ?? "—"}</InfoRow>
                </div>
                <div>
                  <InfoRow label="Bắt đầu sửa">{dateTime(rec.startedAt)}</InfoRow>
                  <InfoRow label="Sửa xong">{dateTime(rec.finishedAt)}</InfoRow>
                  <InfoRow label="Thời gian sửa">{minutesToText(rec.repairMinutes)}</InfoRow>
                  <InfoRow label="Thời gian dừng máy">{st === "COMPLETED" ? minutesToText(rec.downtimeMinutes) : "Tính khi nghiệm thu"}</InfoRow>
                  {rec.acceptancePassed != null && (
                    <InfoRow label="Nghiệm thu">{rec.acceptancePassed ? <Badge color="green">Đạt</Badge> : <Badge color="red">Không đạt</Badge>} {rec.acceptanceNote} {rec.acceptedBy ? `· ${rec.acceptedBy.fullName} ${dateTime(rec.acceptedAt)}` : ""}</InfoRow>
                  )}
                </div>
              </div>
            )}
          </Card>
          <Card>
            <CardHeader title="Vật tư sử dụng" sub={matTotal ? `Tổng ${money(matTotal)}` : undefined}
              action={working && can("stock.out") && <Button size="sm" variant="secondary" onClick={() => setDlg("material")}>+ Xuất vật tư</Button>} />
            {r.materials.length === 0 ? <Empty text="Chưa dùng vật tư" /> : (
              <ul className="divide-y divide-slate-100 text-sm">
                {r.materials.map((m) => (
                  <li key={m.id} className="flex items-center gap-2 px-4 py-2">
                    <div className="flex-1"><b>{m.sparePart.code}</b> {m.sparePart.name}<div className="text-xs text-slate-500">{num(m.quantity)} {m.sparePart.unit} × {money(m.unitPrice)}</div></div>
                    <div className="font-medium">{money(m.totalCost)}</div>
                    {working && can("stock.out") && <Button size="icon" variant="ghost" className="text-red-600" aria-label="Trả lại kho" onClick={() => returnMat(m.id)}><Trash2 className="h-4 w-4" /></Button>}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card className="space-y-4 p-4">
            <Attachments title="Ảnh / video sự cố" entityType="REPAIR_INCIDENT" entityId={r.id} items={r.attachments} canEdit={!closed && can("repair.create", "repair.update")} onChange={reload} accept="image/*,video/*" capture />
            <Attachments title="Ảnh trước khi sửa" entityType="REPAIR_BEFORE" entityId={r.id} items={r.attachments} canEdit={working && can("repair.update")} onChange={reload} accept="image/*,video/*" capture />
            <Attachments title="Ảnh sau khi sửa" entityType="REPAIR_AFTER" entityId={r.id} items={r.attachments} canEdit={(working || st === "WAITING_ACCEPTANCE") && can("repair.update", "repair.approve")} onChange={reload} accept="image/*,video/*" capture />
          </Card>
        </div>
        <div className="space-y-4">
          <Card>
            <CardHeader title="Chi phí" />
            <div className="px-4 py-2">
              <InfoRow label="Vật tư">{money(st === "COMPLETED" ? rec?.materialCost : matTotal)}</InfoRow>
              <InfoRow label="Nhân công">{rec && Number(rec.laborCost) ? money(rec.laborCost) : st === "COMPLETED" ? "0 đ" : "Tự tính khi nghiệm thu nếu để trống"}</InfoRow>
              <InfoRow label="Thuê ngoài">{money(rec?.outsourceCost ?? 0)}</InfoRow>
              {st === "COMPLETED" && <InfoRow label="Tổng"><b>{money(total)}</b></InfoRow>}
            </div>
            {r.costs.length > 0 && (
              <div className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">
                Đã ghi vào sổ chi phí: {r.costs.map((c) => `${labelOf(COST_CATEGORY, c.category)} ${money(c.amount)}`).join(" · ")}
              </div>
            )}
          </Card>
          <Card>
            <CardHeader title="Thiết bị" />
            <div className="px-4 py-2">
              <InfoRow label="Tình trạng"><StatusBadge map={ASSET_STATUS} value={r.asset.status} /></InfoRow>
              <InfoRow label="Đã sửa trước đây">{r.previousRepairs} lần</InfoRow>
            </div>
            <div className="px-4 pb-3"><Link className="text-sm text-brand-700 hover:underline" href={`/tai-san/${r.asset.id}`}>Xem lý lịch máy →</Link></div>
          </Card>
          <Card>
            <CardHeader title="Lịch sử phiếu" />
            <ol className="relative space-y-3 px-4 py-3">
              {r.statusHistory.map((h) => (
                <li key={h.id} className="flex gap-2 text-sm">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                  <div>
                    <div><StatusBadge map={REPAIR_STATUS} value={h.toStatus} /> <span className="text-xs text-slate-500">{dateTime(h.changedAt)}</span></div>
                    <div className="text-xs text-slate-600">{h.changedBy?.fullName ?? "Hệ thống"}{h.note ? ` – ${h.note}` : ""}</div>
                  </div>
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>

      {dlg === "delete" && <DeleteDialog id={r.id} code={r.code} onClose={() => setDlg(null)} />}
      {dlg === "accept" && <AcceptDialog r={r} busy={busy} onClose={() => setDlg(null)} onOk={(tid) => act("accept", { technicianId: tid })} />}
      {dlg === "edit" && <EditDialog r={r} onClose={() => setDlg(null)} onDone={reload} />}
      {dlg === "material" && <MaterialDialog url={`/api/repairs/${id}/materials`} onClose={() => setDlg(null)} onDone={reload} />}
      <ReasonDialog open={dlg === "wait"} title="Chuyển sang chờ vật tư" label="Cần vật tư gì?" confirmText="Chờ vật tư" onClose={() => setDlg(null)} onConfirm={(note) => act("wait_parts", { note })}>
        <p className="mb-3 text-sm text-slate-600">Người phụ trách kho sẽ nhận thông báo.</p>
      </ReasonDialog>
      <ReasonDialog open={dlg === "approve"} title="Nghiệm thu đạt" label="Nhận xét nghiệm thu" required={false} confirmText="Xác nhận đạt" onClose={() => setDlg(null)} onConfirm={(note) => act("approve", { note })}>
        <p className="mb-3 text-sm text-slate-600">Sau khi nghiệm thu: phiếu đóng, chi phí ghi vào sổ, máy trở lại “Đang hoạt động” (nếu không còn sự cố khác).</p>
      </ReasonDialog>
      <ReasonDialog open={dlg === "reject"} danger title="Nghiệm thu không đạt" label="Lý do không đạt" confirmText="Trả lại để sửa tiếp" onClose={() => setDlg(null)} onConfirm={(note) => act("reject", { note })} />
      <ReasonDialog open={dlg === "cancel"} danger title="Hủy phiếu sửa chữa" label="Lý do hủy" confirmText="Hủy phiếu" onClose={() => setDlg(null)} onConfirm={(note) => act("cancel", { note })}>
        <p className="mb-3 text-sm text-slate-600">Vật tư đã xuất cho phiếu sẽ được trả lại kho.</p>
      </ReasonDialog>
    </div>
  );
}

function AcceptDialog({ r, busy, onClose, onOk }: { r: R; busy: boolean; onClose: () => void; onOk: (technicianId: number | null) => void }) {
  const { me } = useAuth();
  const opts = useOptions("users");
  const techs = (opts.users ?? []).filter((u) => u.role.code === "TECHNICIAN" || u.role.code === "MANAGER" || u.role.code === "ADMIN");
  const [tid, setTid] = useState(String(r.technicianId ?? me.id));
  return (
    <Dialog open onClose={onClose} title="Tiếp nhận phiếu" footer={<><Button variant="secondary" onClick={onClose}>Đóng</Button><Button loading={busy} onClick={() => onOk(Number(tid) || null)}><Wrench className="h-4 w-4" /> Tiếp nhận và bắt đầu sửa</Button></>}>
      <Field label="Kỹ thuật phụ trách">
        <Select value={tid} onChange={(e) => setTid(e.target.value)}>
          {techs.map((u) => <option key={u.id} value={u.id}>{u.fullName}{u.id === me.id ? " (tôi)" : ""}</option>)}
        </Select>
      </Field>
    </Dialog>
  );
}

function EditDialog({ r, onClose, onDone }: { r: R; onClose: () => void; onDone: () => void }) {
  const opts = useOptions("users");
  const rec = r.record;
  const [v, setV] = useState({
    severity: r.severity, priority: r.priority, technicianId: r.technicianId ? String(r.technicianId) : "", machineStopped: r.machineStopped,
    causeCategory: rec?.causeCategory ?? "", cause: rec?.cause ?? "", solution: rec?.solution ?? "",
    laborCost: rec && Number(rec.laborCost) ? String(Number(rec.laborCost)) : "", outsourceCost: rec && Number(rec.outsourceCost) ? String(Number(rec.outsourceCost)) : "",
    startedAt: toDateTimeInput(rec?.startedAt ?? r.receivedAt),
  });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof v, val: string | boolean) => setV((x) => ({ ...x, [k]: val }));
  async function save() {
    setBusy(true);
    try {
      await api(`/api/repairs/${r.id}`, { method: "PATCH", json: { ...v, technicianId: v.technicianId ? Number(v.technicianId) : null, causeCategory: v.causeCategory || null } });
      toast.success("Đã lưu");
      onClose();
      onDone();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog wide open onClose={onClose} title="Ghi kết quả sửa chữa" footer={<><Button variant="secondary" onClick={onClose}>Đóng</Button><Button loading={busy} onClick={save}>Lưu</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nhóm nguyên nhân">
          <Select value={v.causeCategory} onChange={(e) => set("causeCategory", e.target.value)}>
            <option value="">— Chọn —</option>
            {Object.entries(FAILURE_CAUSE).map(([k, x]) => <option key={k} value={k}>{x}</option>)}
          </Select>
        </Field>
        <Field label="Bắt đầu sửa lúc"><Input type="datetime-local" value={v.startedAt} onChange={(e) => set("startedAt", e.target.value)} /></Field>
        <Field label="Nguyên nhân" className="sm:col-span-2"><Textarea rows={2} value={v.cause} onChange={(e) => set("cause", e.target.value)} placeholder="Ví dụ: Bạc đạn trục chính bị mòn" /></Field>
        <Field label="Cách xử lý" className="sm:col-span-2"><Textarea rows={2} value={v.solution} onChange={(e) => set("solution", e.target.value)} placeholder="Ví dụ: Thay bạc đạn 6310, tra mỡ, chạy thử 30 phút" /></Field>
        <Field label="Nhân công (đồng)" hint="Để trống = tự tính theo giờ sửa khi nghiệm thu"><Input type="number" min={0} value={v.laborCost} onChange={(e) => set("laborCost", e.target.value)} /></Field>
        <Field label="Thuê ngoài (đồng)"><Input type="number" min={0} value={v.outsourceCost} onChange={(e) => set("outsourceCost", e.target.value)} /></Field>
        <Field label="Mức độ">
          <Select value={v.severity} onChange={(e) => set("severity", e.target.value)}>{Object.entries(SEVERITY).map(([k, x]) => <option key={k} value={k}>{x.label}</option>)}</Select>
        </Field>
        <Field label="Ưu tiên">
          <Select value={v.priority} onChange={(e) => set("priority", e.target.value)}>{Object.entries(PRIORITY).map(([k, x]) => <option key={k} value={k}>{x.label}</option>)}</Select>
        </Field>
        <Field label="Kỹ thuật phụ trách">
          <Select value={v.technicianId} onChange={(e) => set("technicianId", e.target.value)}>
            <option value="">— Chưa giao —</option>
            {opts.users?.filter((u) => u.role.code !== "OPERATOR").map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
          </Select>
        </Field>
        <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={v.machineStopped} onChange={(e) => set("machineStopped", e.target.checked)} /> Máy phải dừng</label>
      </div>
    </Dialog>
  );
}

type DeletePreview = {
  code: string; status: string; asset: { code: string; name: string };
  counts: { record: number; statusHistory: number; costs: number; costAmount: number; materials: number; inventoryTxns: number; attachments: number; notifications: number; assetStatusHistory: number; auditLogsKept: number };
  materials: { code: string; name: string; unit: string; quantity: number }[];
};

// Xóa hẳn phiếu – chỉ Admin (máy chủ cũng kiểm tra). Phải gõ đúng mã phiếu; phần mềm tự sao lưu trước khi xóa.
function DeleteDialog({ id, code, onClose }: { id: number; code: string; onClose: () => void }) {
  const router = useRouter();
  const [p, setP] = useState<DeletePreview | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<DeletePreview>(`/api/repairs/${id}/delete`).then(setP, (e: Error) => setErr(e.message));
  }, [id]);
  const ok = typed.trim().toUpperCase() === code.toUpperCase();
  async function run() {
    setBusy(true);
    try {
      const r = await api<{ backupFile: string }>(`/api/repairs/${id}/delete`, { method: "POST", json: { confirm: typed.trim() } });
      toast.success(`Đã xóa phiếu ${code} (đã sao lưu trước: ${r.backupFile})`);
      router.replace("/sua-chua");
    } catch (e) {
      toast.error((e as Error).message);
      setBusy(false);
    }
  }
  const c = p?.counts;
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Xóa hẳn phiếu ${code}`}
      footer={<><Button variant="secondary" onClick={onClose}>Đóng</Button><Button variant="danger" disabled={!ok || !p} loading={busy} onClick={run}><Trash2 className="h-4 w-4" /> Xóa hẳn phiếu</Button></>}
    >
      {err ? <p className="text-sm text-red-600">{err}</p> : !p || !c ? <Spinner /> : (
        <div className="space-y-3 text-sm">
          <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-700">Chỉ dùng cho phiếu nhập nhầm / phiếu thử. Xóa xong không khôi phục được trên phần mềm (chỉ phục hồi từ bản sao lưu). Phần mềm tự sao lưu trước khi xóa và ghi vào nhật ký hệ thống.</p>
          <p>Máy {p.asset.code} – {p.asset.name} · trạng thái phiếu: {labelOf(REPAIR_STATUS, p.status)}</p>
          <ul className="list-disc space-y-0.5 pl-5 text-slate-700">
            <li>Kết quả sửa: {c.record} · lịch sử phiếu: {c.statusHistory} dòng</li>
            <li>Chi phí: {c.costs} dòng ({money(c.costAmount)}) – bỏ khỏi báo cáo chi phí và KPI</li>
            <li>Vật tư đã xuất: {c.materials} dòng{c.materials ? " – trả lại kho" : ""}{p.materials.length ? `: ${p.materials.map((m) => `${m.name} ${num(m.quantity)} ${m.unit}`).join(", ")}` : ""}</li>
            <li>Ảnh/file: {c.attachments} · thông báo: {c.notifications} · lịch sử tình trạng máy: {c.assetStatusHistory}</li>
            <li>Phiếu nhập/xuất kho liên quan: {c.inventoryTxns} – vẫn giữ trong lịch sử kho</li>
            <li>Nhật ký hệ thống cũ của phiếu ({c.auditLogsKept} dòng) giữ nguyên</li>
          </ul>
          <Field label={`Gõ mã phiếu ${code} để xác nhận`}>
            <Input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={code} autoComplete="off" />
          </Field>
        </div>
      )}
    </Dialog>
  );
}
