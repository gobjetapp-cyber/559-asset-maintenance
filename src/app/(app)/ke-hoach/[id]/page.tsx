"use client";
import Link from "next/link";
import { use, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckCircle2, Pause, Pencil, Play, Trash2, XCircle } from "lucide-react";
import { api, useFetch } from "@/lib/client";
import { useAuth } from "@/components/auth-provider";
import { ReasonDialog } from "@/components/shared";
import { Badge, Button, Card, CardHeader, Empty, ErrorBox, InfoRow, PageHeader, Spinner, StatusBadge, Table, Td, Th } from "@/components/ui";
import { FREQUENCY, PLAN_STATUS, TASK_STATUS, ASSET_STATUS, type FrequencyKey } from "@/lib/labels";
import { date, dateTime, money, num } from "@/lib/format";
import { cycleText } from "@/lib/schedule";
import { dueBadge } from "../plan-list";

type Plan = {
  id: number; code: string; title: string; description: string | null; status: string; frequencyType: FrequencyKey; intervalValue: number;
  startDate: string; lastDoneAt: string | null; lastDoneMeter: string | null; nextDueDate: string | null; nextDueMeter: string | null; remindDaysBefore: number;
  estimatedMinutes: number | null; materialsNote: string | null; estimatedCost: string | null; note: string | null; approvedAt: string | null; createdAt: string;
  asset: { id: number; code: string; name: string; status: string; runningHours: string; operationCycles: number };
  assignee: { fullName: string } | null; approvedBy: { fullName: string } | null; createdBy: { fullName: string } | null;
  checklist: { id: number; content: string; standard: string | null; isRequired: boolean }[];
  tasks: { id: number; code: string; dueDate: string; status: string; completedAt: string | null; skipReason: string | null; assignee: { fullName: string } | null; record: { result: string | null; exceptionReason: string | null } | null }[];
};

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { can } = useAuth();
  const { data, error, reload } = useFetch<{ plan: Plan }>(`/api/plans/${id}`);
  const [dlg, setDlg] = useState<null | "pause" | "cancel">(null);
  const [busy, setBusy] = useState(false);
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <Spinner />;
  const p = data.plan;
  const meter = p.frequencyType === "RUNNING_HOURS" || p.frequencyType === "CYCLES";
  const unit = FREQUENCY[p.frequencyType].unit;
  const current = p.frequencyType === "RUNNING_HOURS" ? Number(p.asset.runningHours) : p.asset.operationCycles;
  const openTask = p.tasks.find((t) => t.status === "PENDING" || t.status === "IN_PROGRESS");
  const hasHistory = p.tasks.some((t) => ["COMPLETED", "SKIPPED", "IN_PROGRESS"].includes(t.status));

  async function act(action: string, reason?: string) {
    setBusy(true);
    try {
      await api(`/api/plans/${id}/action`, { method: "POST", json: { action, reason } });
      toast.success("Đã cập nhật kế hoạch");
      setDlg(null);
      reload();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (!confirm(`Xóa hẳn kế hoạch ${p.code}? Chỉ xóa được khi chưa thực hiện lần nào.`)) return;
    try {
      await api(`/api/plans/${id}`, { method: "DELETE" });
      toast.success("Đã xóa kế hoạch");
      router.push("/ke-hoach");
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <div>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-2">{p.code} <StatusBadge map={PLAN_STATUS} value={p.status} /></span>}
        sub={<>{p.title} · <Link className="text-brand-700 hover:underline" href={`/tai-san/${p.asset.id}`}>{p.asset.code} – {p.asset.name}</Link></>}
        actions={
          <>
            {openTask && <Link href={`/viec-bao-tri/${openTask.id}`}><Button>{openTask.status === "IN_PROGRESS" ? "Tiếp tục bảo trì" : "Mở việc cần làm"}</Button></Link>}
            {can("plan.approve") && p.status === "DRAFT" && <Button variant="success" loading={busy} onClick={() => act("approve")}><CheckCircle2 className="h-4 w-4" /> Duyệt</Button>}
            {can("plan.approve") && p.status === "PAUSED" && <Button variant="success" loading={busy} onClick={() => act("resume")}><Play className="h-4 w-4" /> Áp dụng lại</Button>}
            {can("plan.approve") && p.status === "APPROVED" && <Button variant="secondary" onClick={() => setDlg("pause")}><Pause className="h-4 w-4" /> Tạm dừng</Button>}
            {can("plan.edit") && p.status !== "CANCELLED" && <Link href={`/ke-hoach/${id}/sua`}><Button variant="secondary"><Pencil className="h-4 w-4" /> Sửa</Button></Link>}
            {can("plan.approve") && p.status !== "CANCELLED" && hasHistory && <Button variant="secondary" className="text-red-600" onClick={() => setDlg("cancel")}><XCircle className="h-4 w-4" /> Hủy kế hoạch</Button>}
            {can("plan.edit") && !hasHistory && <Button variant="secondary" className="text-red-600" onClick={remove}><Trash2 className="h-4 w-4" /> Xóa</Button>}
          </>
        }
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Thông tin kế hoạch" />
          <div className="grid gap-x-6 p-4 sm:grid-cols-2">
            <div>
              <InfoRow label="Chu kỳ">{cycleText(p.frequencyType, p.intervalValue)}</InfoRow>
              <InfoRow label="Bắt đầu áp dụng">{date(p.startDate)}</InfoRow>
              <InfoRow label="Lần gần nhất">{date(p.lastDoneAt)}{meter && p.lastDoneMeter ? ` (mốc ${num(p.lastDoneMeter, 0)} ${unit})` : ""}</InfoRow>
              <InfoRow label="Lần tới">
                {meter ? <>Mốc {num(p.nextDueMeter, 0)} {unit} <span className="text-slate-500">(hiện {num(current, 0)}, ước tính {date(p.nextDueDate)})</span></> : date(p.nextDueDate)}{" "}
                {p.status === "APPROVED" && dueBadge(p.nextDueDate, p.remindDaysBefore)}
              </InfoRow>
              <InfoRow label="Báo trước">{p.remindDaysBefore} ngày</InfoRow>
            </div>
            <div>
              <InfoRow label="Phụ trách">{p.assignee?.fullName ?? "Chưa giao"}</InfoRow>
              <InfoRow label="Thời gian dự kiến">{p.estimatedMinutes ? `${p.estimatedMinutes} phút` : "—"}</InfoRow>
              <InfoRow label="Chi phí dự kiến">{p.estimatedCost ? money(p.estimatedCost) : "—"}</InfoRow>
              <InfoRow label="Người lập">{p.createdBy?.fullName ?? "—"} · {date(p.createdAt)}</InfoRow>
              <InfoRow label="Người duyệt">{p.approvedBy ? `${p.approvedBy.fullName} · ${dateTime(p.approvedAt)}` : "Chưa duyệt"}</InfoRow>
              <InfoRow label="Tình trạng máy"><StatusBadge map={ASSET_STATUS} value={p.asset.status} /></InfoRow>
            </div>
            {(p.materialsNote || p.description || p.note) && (
              <div className="mt-3 space-y-2 text-sm sm:col-span-2">
                {p.materialsNote && <p><b>Vật tư cần chuẩn bị:</b> {p.materialsNote}</p>}
                {p.description && <p className="whitespace-pre-line"><b>Hướng dẫn:</b> {p.description}</p>}
                {p.note && <p><b>Ghi chú:</b> {p.note}</p>}
              </div>
            )}
          </div>
        </Card>
        <Card>
          <CardHeader title={`Danh sách kiểm tra (${p.checklist.length})`} />
          {p.checklist.length === 0 ? <Empty text="Chưa có mục kiểm tra" /> : (
            <ol className="divide-y divide-slate-100 text-sm">
              {p.checklist.map((c, i) => (
                <li key={c.id} className="flex gap-2 px-4 py-2">
                  <span className="w-5 shrink-0 text-slate-400">{i + 1}.</span>
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">{c.content} {c.isRequired && <Badge color="red" className="ml-1">Bắt buộc</Badge>}</div>
                    {c.standard && <div className="text-xs text-slate-500">{c.standard}</div>}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>
      <Card className="mt-4">
        <CardHeader title="Các lần thực hiện" sub="100 lần gần nhất" />
        {p.tasks.length === 0 ? <Empty text={p.status === "DRAFT" ? "Kế hoạch chờ duyệt – duyệt xong hệ thống tự tạo việc cần làm" : "Chưa có lần thực hiện nào"} /> : (
          <Table>
            <thead><tr><Th>Mã việc</Th><Th>Hạn</Th><Th>Trạng thái</Th><Th>Hoàn thành</Th><Th>Người làm</Th><Th>Kết quả / ghi chú</Th></tr></thead>
            <tbody>
              {p.tasks.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50">
                  <Td><Link href={`/viec-bao-tri/${t.id}`} className="font-medium text-brand-700 hover:underline">{t.code}</Link></Td>
                  <Td>{date(t.dueDate)}</Td>
                  <Td><StatusBadge map={TASK_STATUS} value={t.status} /></Td>
                  <Td>{dateTime(t.completedAt)}</Td>
                  <Td>{t.assignee?.fullName ?? "—"}</Td>
                  <Td className="text-xs">
                    {t.record?.result === "NEEDS_REPAIR" && <Badge color="red">Cần sửa chữa</Badge>}
                    {t.record?.result === "GOOD" && <Badge color="green">Máy tốt</Badge>}
                    {t.record?.exceptionReason && <div className="text-amber-700">Ngoại lệ: {t.record.exceptionReason}</div>}
                    {t.skipReason && <div className="text-slate-500">{t.skipReason}</div>}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <ReasonDialog open={dlg === "pause"} title="Tạm dừng kế hoạch" label="Lý do tạm dừng" confirmText="Tạm dừng" required={false} onClose={() => setDlg(null)} onConfirm={(r) => act("pause", r)}>
        <p className="mb-3 text-sm text-slate-600">Việc chưa bắt đầu sẽ bị hủy. Khi áp dụng lại, hệ thống tự tạo lịch mới.</p>
      </ReasonDialog>
      <ReasonDialog open={dlg === "cancel"} danger title="Hủy kế hoạch" label="Lý do hủy" confirmText="Hủy kế hoạch" onClose={() => setDlg(null)} onConfirm={(r) => act("cancel", r)}>
        <p className="mb-3 text-sm text-slate-600">Kế hoạch đã có lịch sử nên không xóa, chỉ hủy. Lịch sử thực hiện vẫn được giữ.</p>
      </ReasonDialog>
    </div>
  );
}
