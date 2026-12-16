"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { Pencil, RefreshCw, Gauge, AlertTriangle, FileDown, QrCode, Trash2, CalendarPlus } from "lucide-react";
import { toast } from "sonner";
import { api, download, useFetch } from "@/lib/client";
import { useAuth } from "@/components/auth-provider";
import { Attachments, type AttachmentItem } from "@/components/shared";
import { AssetInstallCard } from "@/components/installations";
import {
  Badge, Button, Card, CardHeader, Dialog, Empty, ErrorBox, Field, InfoRow, Input, PageHeader, Select, Spinner, StatCard, StatusBadge, Table, Tabs, Td, Textarea, Th,
} from "@/components/ui";
import { MoneyBarChart, SimpleLineChart } from "@/components/charts";
import { ASSET_STATUS, FAILURE_CAUSE, PLAN_STATUS, REPAIR_STATUS, SEVERITY, TASK_STATUS, labelOf } from "@/lib/labels";
import { date, dateTime, minutesToText, money, num } from "@/lib/format";
import { cycleText } from "@/lib/schedule";
import type { FrequencyKey } from "@/lib/labels";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Detail = {
  asset: any;
  summary: { totalCost: number; costBySource: Record<string, number>; repairCount: number; downtimeMinutes: number; repairMinutes: number };
  openRepairs: { id: number; code: string; status: string; severity: string; detectedAt: string; description: string }[];
  pendingTasks: { id: number; code: string; dueDate: string; status: string; plan: { title: string } }[];
  attachments: AttachmentItem[];
};
type History = {
  maintenance: any[];
  repairs: any[];
  materials: any[];
  statusHistory: any[];
  meters: any[];
  months: { label: string; preventive: number; corrective: number; other: number; downtimeHours: number; failures: number }[];
};

type TabKey = "info" | "plans" | "maint" | "repairs" | "parts" | "cost" | "status" | "files";

export default function AssetDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { can } = useAuth();
  const { data, error, reload } = useFetch<Detail>(`/api/assets/${id}`);
  const hist = useFetch<History>(`/api/assets/${id}/history`);
  const [tab, setTab] = useState<TabKey>("info");
  const [statusOpen, setStatusOpen] = useState(false);
  const [meterOpen, setMeterOpen] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <Spinner />;
  const a = data.asset;
  const s = data.summary;
  const refresh = () => {
    reload();
    hist.reload();
  };

  async function remove() {
    if (!confirm(`Xóa tài sản ${a.code}? Chỉ xóa được khi tài sản nhập nhầm, chưa có lịch sử.`)) return;
    try {
      await api(`/api/assets/${id}`, { method: "DELETE" });
      toast.success("Đã xóa tài sản");
      router.push("/tai-san");
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <div>
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            {a.code} – {a.name} <StatusBadge map={ASSET_STATUS} value={a.status} />
          </span>
        }
        sub={`${a.category.name}${a.location ? " · " + a.location.name : ""}${a.department ? " · " + a.department.name : ""}`}
        actions={
          <>
            {can("repair.create") && a.status !== "DISPOSED" && (
              <Link href={`/bao-hong?asset=${a.id}`}>
                <Button variant="danger"><AlertTriangle className="h-4 w-4" /> Báo hỏng</Button>
              </Link>
            )}
            {can("asset.meter") && a.status !== "DISPOSED" && (
              <Button variant="secondary" onClick={() => setMeterOpen(true)}><Gauge className="h-4 w-4" /> Ghi giờ chạy</Button>
            )}
            {can("asset.edit") && (
              <Link href={`/tai-san/${a.id}/sua`}>
                <Button variant="secondary"><Pencil className="h-4 w-4" /> Sửa</Button>
              </Link>
            )}
            {can("asset.status") && a.status !== "DISPOSED" && (
              <Button variant="secondary" onClick={() => setStatusOpen(true)}><RefreshCw className="h-4 w-4" /> Đổi tình trạng</Button>
            )}
            <Link href={`/tai-san/${a.id}/tem`}>
              <Button variant="secondary"><QrCode className="h-4 w-4" /> Tem QR</Button>
            </Link>
            <Button
              variant="secondary"
              loading={pdfBusy}
              onClick={async () => {
                setPdfBusy(true);
                try {
                  await download(`/api/assets/${a.id}/pdf`, `ly-lich-${a.code}.pdf`);
                } catch (e) {
                  toast.error((e as Error).message);
                } finally {
                  setPdfBusy(false);
                }
              }}
            >
              <FileDown className="h-4 w-4" /> In lý lịch (PDF)
            </Button>
            {can("asset.delete") && (
              <Button variant="ghost" className="text-red-600" onClick={remove}><Trash2 className="h-4 w-4" /> Xóa</Button>
            )}
          </>
        }
      />

      {data.openRepairs.length > 0 && (
        <div className="mb-3 space-y-2">
          {data.openRepairs.map((r) => (
            <Link key={r.id} href={`/sua-chua/${r.id}`} className="flex flex-wrap items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              <AlertTriangle className="h-4 w-4" /> Phiếu {r.code}: {r.description} <StatusBadge map={REPAIR_STATUS} value={r.status} />
            </Link>
          ))}
        </div>
      )}

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Chi phí tích lũy" value={money(s.totalCost)} tone="blue" />
        <StatCard label="Số lần sửa chữa" value={s.repairCount} tone="amber" />
        <StatCard label="Tổng thời gian dừng máy" value={minutesToText(s.downtimeMinutes)} tone="red" />
        <StatCard label="Số giờ chạy" value={`${num(a.runningHours, 1)} giờ`} tone="slate" sub={`${num(a.operationCycles, 0)} mẻ`} />
      </div>

      <Tabs<TabKey>
        value={tab}
        onChange={setTab}
        tabs={[
          { key: "info", label: "Thông tin" },
          { key: "plans", label: `Lịch bảo trì (${a.plans.length})` },
          { key: "maint", label: "Lịch sử bảo trì" },
          { key: "repairs", label: "Sửa chữa – hỏng hóc" },
          { key: "parts", label: "Vật tư đã thay" },
          { key: "cost", label: "Chi phí – biểu đồ" },
          { key: "status", label: "Tình trạng – giờ chạy" },
          { key: "files", label: `Ảnh – tài liệu (${data.attachments.length})` },
        ]}
      />

      {tab === "info" && (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader title="Thông tin cơ bản" />
            <div className="grid gap-x-6 p-4 md:grid-cols-2">
              <div>
                <InfoRow label="Mã tài sản">{a.code}</InfoRow>
                <InfoRow label="Tên">{a.name}</InfoRow>
                <InfoRow label="Nhóm">{a.category.name}</InfoRow>
                <InfoRow label="Loại thiết bị">{a.equipmentType}</InfoRow>
                <InfoRow label="Hãng / Model">{[a.manufacturer, a.model].filter(Boolean).join(" / ") || null}</InfoRow>
                <InfoRow label="Số serial">{a.serialNumber}</InfoRow>
                <InfoRow label="Năm sản xuất">{a.manufactureYear}</InfoRow>
                <InfoRow label="Công suất">{a.power}</InfoRow>
              </div>
              <div>
                <InfoRow label="Ngày mua">{date(a.purchaseDate)}</InfoRow>
                <InfoRow label="Đưa vào sử dụng">{date(a.commissionDate)}</InfoRow>
                <InfoRow label="Nhà cung cấp">{a.supplier?.name}</InfoRow>
                <InfoRow label="Nguyên giá">{a.originalCost != null ? money(a.originalCost) : null}</InfoRow>
                <InfoRow label="Khấu hao">{a.depreciationMonths ? `${a.depreciationMonths} tháng` : null}</InfoRow>
                <InfoRow label="Vị trí lắp đặt">{a.location?.name}</InfoRow>
                <InfoRow label="Bộ phận sử dụng">{a.department?.name}</InfoRow>
                <InfoRow label="Người phụ trách">{a.responsibleUser?.fullName}</InfoRow>
              </div>
            </div>
            {a.disposedAt && (
              <div className="mx-4 mb-4 rounded-lg bg-zinc-100 p-3 text-sm">
                Thanh lý ngày {date(a.disposedAt)}: {a.disposalReason}
              </div>
            )}
          </Card>
          <div className="space-y-4">
            <Card>
              <CardHeader title="Thông số kỹ thuật" />
              <div className="whitespace-pre-line p-4 text-sm text-slate-700">{a.specifications || "—"}</div>
            </Card>
            <Card>
              <CardHeader title="Chu kỳ bảo trì" />
              <div className="p-4 text-sm">{a.maintenanceCycle || "—"}</div>
              {a.note && <div className="border-t border-slate-100 p-4 text-sm text-slate-600">Ghi chú: {a.note}</div>}
            </Card>
            {a.spareParts.length > 0 && (
              <Card>
                <CardHeader title="Vật tư dùng cho máy" />
                <div className="divide-y divide-slate-100">
                  {a.spareParts.map((sp: any) => (
                    <Link key={sp.sparePart.id} href={`/vat-tu/${sp.sparePart.id}`} className="flex justify-between px-4 py-2 text-sm hover:bg-slate-50">
                      <span>{sp.sparePart.name}</span>
                      <span className={Number(sp.sparePart.quantityOnHand) <= Number(sp.sparePart.minQuantity) ? "font-semibold text-red-600" : "text-slate-600"}>
                        Tồn {num(sp.sparePart.quantityOnHand)} {sp.sparePart.unit}
                      </span>
                    </Link>
                  ))}
                </div>
              </Card>
            )}
          </div>
        </div>
      )}

      {tab === "plans" && (
        <div className="space-y-4">
          <Card>
            <CardHeader
              title="Kế hoạch bảo trì của máy"
              action={can("plan.create") && a.status !== "DISPOSED" && (
                <Link href={`/ke-hoach/moi?asset=${a.id}`}><Button size="sm"><CalendarPlus className="h-4 w-4" /> Lập kế hoạch</Button></Link>
              )}
            />
            {a.plans.length === 0 ? <Empty text="Chưa có kế hoạch bảo trì" /> : (
              <Table>
                <thead><tr><Th>Mã</Th><Th>Nội dung</Th><Th>Chu kỳ</Th><Th>Lần gần nhất</Th><Th>Lần tiếp theo</Th><Th>Phụ trách</Th><Th>Trạng thái</Th></tr></thead>
                <tbody>
                  {a.plans.map((p: any) => (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <Td><Link className="font-semibold text-brand-700" href={`/ke-hoach/${p.id}`}>{p.code}</Link></Td>
                      <Td>{p.title}<div className="text-xs text-slate-500">{p._count.checklist} mục kiểm tra</div></Td>
                      <Td>{cycleText(p.frequencyType as FrequencyKey, p.intervalValue)}</Td>
                      <Td>{date(p.lastDoneAt)}</Td>
                      <Td>{date(p.nextDueDate)}{p.nextDueMeter && <div className="text-xs text-slate-500">mốc {num(p.nextDueMeter)} giờ</div>}</Td>
                      <Td>{p.assignee?.fullName ?? "—"}</Td>
                      <Td><StatusBadge map={PLAN_STATUS} value={p.status} /></Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
          <Card>
            <CardHeader title="Việc bảo trì chưa làm" />
            {data.pendingTasks.length === 0 ? <Empty text="Không có" /> : (
              <div className="divide-y divide-slate-100">
                {data.pendingTasks.map((t) => (
                  <Link key={t.id} href={`/viec-bao-tri/${t.id}`} className="flex items-center justify-between px-4 py-2 text-sm hover:bg-slate-50">
                    <span>{t.code} – {t.plan.title}</span>
                    <span className="flex items-center gap-2">Hạn {date(t.dueDate)} <StatusBadge map={TASK_STATUS} value={t.status} /></span>
                  </Link>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {tab === "maint" && (
        <Card>
          <CardHeader title="Lịch sử bảo trì định kỳ" sub="Các lần đã hoàn thành hoặc bỏ qua" />
          {!hist.data ? <Spinner /> : hist.data.maintenance.length === 0 ? <Empty /> : (
            <Table>
              <thead><tr><Th>Mã việc</Th><Th>Kế hoạch</Th><Th>Hạn</Th><Th>Hoàn thành</Th><Th>Người làm</Th><Th>Kết quả</Th><Th className="text-right">Chi phí</Th></tr></thead>
              <tbody>
                {hist.data.maintenance.map((t: any) => (
                  <tr key={t.id} className="hover:bg-slate-50">
                    <Td><Link className="font-medium text-brand-700" href={`/viec-bao-tri/${t.id}`}>{t.code}</Link></Td>
                    <Td>{t.plan.title}</Td>
                    <Td>{date(t.dueDate)}</Td>
                    <Td>{dateTime(t.completedAt)}</Td>
                    <Td>{t.record?.performedBy?.fullName ?? "—"}</Td>
                    <Td>
                      {t.status === "SKIPPED" ? <Badge color="slate">Bỏ qua: {t.skipReason}</Badge> : (
                        <div>
                          <Badge color={t.record?.result === "NEEDS_REPAIR" ? "amber" : "green"}>{t.record?.result === "NEEDS_REPAIR" ? "Cần sửa" : "Tốt"}</Badge>
                          {t.record?.exceptionReason && <div className="text-xs text-amber-700">Ngoại lệ: {t.record.exceptionReason}</div>}
                        </div>
                      )}
                    </Td>
                    <Td className="text-right">{t.record ? money(Number(t.record.laborCost) + Number(t.record.materialCost) + Number(t.record.outsourceCost)) : "—"}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      )}

      {tab === "repairs" && (
        <Card>
          <CardHeader title="Lịch sử sửa chữa – hỏng hóc" />
          {!hist.data ? <Spinner /> : hist.data.repairs.length === 0 ? <Empty text="Chưa có sự cố" /> : (
            <Table>
              <thead><tr><Th>Phiếu</Th><Th>Phát hiện</Th><Th>Mô tả</Th><Th>Nguyên nhân</Th><Th>Mức độ</Th><Th>Dừng máy</Th><Th className="text-right">Chi phí</Th><Th>Trạng thái</Th></tr></thead>
              <tbody>
                {hist.data.repairs.map((r: any) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <Td><Link className="font-medium text-brand-700" href={`/sua-chua/${r.id}`}>{r.code}</Link></Td>
                    <Td>{dateTime(r.detectedAt)}</Td>
                    <Td className="max-w-xs">{r.description}</Td>
                    <Td className="max-w-xs">
                      {r.record?.cause ?? "—"}
                      {r.record?.causeCategory && <div className="text-xs text-slate-500">{labelOf(FAILURE_CAUSE, r.record.causeCategory)}</div>}
                    </Td>
                    <Td><StatusBadge map={SEVERITY} value={r.severity} /></Td>
                    <Td>{minutesToText(r.record?.downtimeMinutes)}</Td>
                    <Td className="text-right">{r.record ? money(Number(r.record.laborCost) + Number(r.record.materialCost) + Number(r.record.outsourceCost)) : "—"}</Td>
                    <Td><StatusBadge map={REPAIR_STATUS} value={r.status} /></Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      )}

      {tab === "parts" && <AssetInstallCard assetId={Number(id)} />}
      {tab === "parts" && (
        <Card>
          <CardHeader title="Vật tư, linh kiện đã thay" />
          {!hist.data ? <Spinner /> : hist.data.materials.length === 0 ? <Empty /> : (
            <Table>
              <thead><tr><Th>Ngày</Th><Th>Vật tư</Th><Th className="text-right">Số lượng</Th><Th className="text-right">Đơn giá</Th><Th className="text-right">Thành tiền</Th><Th>Cho</Th></tr></thead>
              <tbody>
                {hist.data.materials.map((m: any) => (
                  <tr key={m.id}>
                    <Td>{dateTime(m.createdAt)}</Td>
                    <Td>{m.sparePart.name}<div className="text-xs text-slate-500">{m.sparePart.code}</div></Td>
                    <Td className="text-right">{num(m.quantity)} {m.sparePart.unit}</Td>
                    <Td className="text-right">{money(m.unitPrice)}</Td>
                    <Td className="text-right">{money(m.totalCost)}</Td>
                    <Td>
                      {m.repairRequest ? <Link className="text-brand-700" href={`/sua-chua/${m.repairRequest.id}`}>Sửa chữa {m.repairRequest.code}</Link>
                        : m.maintenanceTask ? <Link className="text-brand-700" href={`/viec-bao-tri/${m.maintenanceTask.id}`}>Bảo trì {m.maintenanceTask.code}</Link> : "—"}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      )}

      {tab === "cost" && (
        <div className="grid gap-4 xl:grid-cols-2">
          <Card>
            <CardHeader title="Chi phí theo tháng (24 tháng)" />
            <div className="p-3">
              {hist.data ? (
                <MoneyBarChart data={hist.data.months} xKey="label" stacked series={[{ key: "preventive", name: "Bảo trì định kỳ" }, { key: "corrective", name: "Sửa chữa" }, { key: "other", name: "Khác" }]} />
              ) : <Spinner />}
            </div>
          </Card>
          <Card>
            <CardHeader title="Thời gian dừng máy theo tháng (giờ)" />
            <div className="p-3">
              {hist.data ? <SimpleLineChart data={hist.data.months} xKey="label" unit=" giờ" series={[{ key: "downtimeHours", name: "Giờ dừng máy", color: "#ec4647" }]} /> : <Spinner />}
            </div>
          </Card>
          <Card className="xl:col-span-2">
            <CardHeader title="Cơ cấu chi phí tích lũy" />
            <div className="grid gap-3 p-4 sm:grid-cols-3">
              <InfoRow label="Bảo trì định kỳ">{money(s.costBySource.PREVENTIVE ?? 0)}</InfoRow>
              <InfoRow label="Sửa chữa đột xuất">{money(s.costBySource.CORRECTIVE ?? 0)}</InfoRow>
              <InfoRow label="Khác / thay thế">{money(s.costBySource.OTHER ?? 0)}</InfoRow>
            </div>
          </Card>
        </div>
      )}

      {tab === "status" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader title="Lịch sử tình trạng" />
            {!hist.data ? <Spinner /> : (
              <div className="max-h-[480px] divide-y divide-slate-100 overflow-y-auto">
                {hist.data.statusHistory.map((h: any) => (
                  <div key={h.id} className="px-4 py-2 text-sm">
                    <div className="flex flex-wrap items-center gap-1">
                      {h.fromStatus && <StatusBadge map={ASSET_STATUS} value={h.fromStatus} />}
                      {h.fromStatus && "→"}
                      <StatusBadge map={ASSET_STATUS} value={h.toStatus} />
                      <span className="ml-auto text-xs text-slate-500">{dateTime(h.changedAt)}</span>
                    </div>
                    <div className="text-slate-600">{h.reason} {h.changedBy && <span className="text-xs text-slate-400">– {h.changedBy.fullName}</span>}</div>
                  </div>
                ))}
              </div>
            )}
          </Card>
          <Card>
            <CardHeader title="Số giờ chạy đã ghi" />
            {!hist.data ? <Spinner /> : hist.data.meters.length === 0 ? <Empty /> : (
              <Table>
                <thead><tr><Th>Thời điểm</Th><Th className="text-right">Giờ chạy</Th><Th className="text-right">Số mẻ</Th><Th>Người ghi</Th></tr></thead>
                <tbody>
                  {hist.data.meters.map((m: any) => (
                    <tr key={m.id}><Td>{dateTime(m.readingAt)}</Td><Td className="text-right">{num(m.runningHours, 1)}</Td><Td className="text-right">{num(m.cycles, 0)}</Td><Td>{m.recordedBy?.fullName ?? "—"}</Td></tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
        </div>
      )}

      {tab === "files" && (
        <Card className="space-y-6 p-4">
          <Attachments title="Hình ảnh thiết bị" entityType="ASSET_IMAGE" entityId={a.id} items={data.attachments} canEdit={can("asset.edit")} onChange={reload} accept="image/*" />
          <Attachments title="Tài liệu kỹ thuật, hướng dẫn sử dụng" entityType="ASSET_DOC" entityId={a.id} items={data.attachments} canEdit={can("asset.edit")} onChange={reload} />
        </Card>
      )}

      <StatusDialog open={statusOpen} onClose={() => setStatusOpen(false)} asset={a} onDone={refresh} />
      <MeterDialog open={meterOpen} onClose={() => setMeterOpen(false)} asset={a} onDone={refresh} />
    </div>
  );
}

function StatusDialog({ open, onClose, asset, onDone }: { open: boolean; onClose: () => void; asset: any; onDone: () => void }) {
  const [status, setStatus] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Đổi tình trạng ${asset.code}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Đóng</Button>
          <Button
            loading={busy}
            disabled={!status}
            variant={status === "DISPOSED" ? "danger" : "primary"}
            onClick={async () => {
              setBusy(true);
              try {
                await api(`/api/assets/${asset.id}/status`, { method: "POST", json: { status, reason } });
                toast.success("Đã cập nhật tình trạng");
                onClose();
                onDone();
              } catch (e) {
                toast.error((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            Lưu
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Tình trạng mới" required>
          <Select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">— Chọn —</option>
            {Object.entries(ASSET_STATUS).filter(([k]) => k !== asset.status).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </Select>
        </Field>
        {status === "DISPOSED" && <p className="rounded bg-amber-50 p-2 text-sm text-amber-800">Thanh lý: kế hoạch bảo trì của máy sẽ bị hủy. Lịch sử bảo trì, sửa chữa, chi phí vẫn được giữ nguyên.</p>}
        {status === "STOPPED" && <p className="rounded bg-slate-50 p-2 text-sm text-slate-700">Ngừng hoạt động: kế hoạch bảo trì sẽ tạm dừng, việc chưa làm bị hủy.</p>}
        <Field label="Lý do" required={status === "DISPOSED" || status === "STOPPED"}>
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </div>
    </Dialog>
  );
}

function MeterDialog({ open, onClose, asset, onDone }: { open: boolean; onClose: () => void; asset: any; onDone: () => void }) {
  const [hours, setHours] = useState("");
  const [cycles, setCycles] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Ghi số giờ chạy ${asset.code}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Đóng</Button>
          <Button
            loading={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await api(`/api/assets/${asset.id}/meter`, { method: "POST", json: { runningHours: hours, cycles } });
                toast.success("Đã ghi số máy");
                setHours("");
                setCycles("");
                onClose();
                onDone();
              } catch (e) {
                toast.error((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            Lưu
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Số giờ chạy (đồng hồ máy)" hint={`Hiện tại: ${num(asset.runningHours, 1)} giờ`}>
          <Input type="number" inputMode="decimal" step="0.1" value={hours} onChange={(e) => setHours(e.target.value)} />
        </Field>
        <Field label="Số mẻ / chu kỳ" hint={`Hiện tại: ${num(asset.operationCycles, 0)}`}>
          <Input type="number" inputMode="numeric" value={cycles} onChange={(e) => setCycles(e.target.value)} />
        </Field>
      </div>
    </Dialog>
  );
}

