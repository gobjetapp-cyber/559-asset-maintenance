"use client";
import { useState } from "react";
import { AlertTriangle, CheckCircle2, CloudUpload, Download, HardDrive, Mail, RotateCcw, Save, Send } from "lucide-react";
import { toast } from "sonner";
import { api, download, useFetch } from "@/lib/client";
import { useAuth } from "@/components/auth-provider";
import { Button, Card, CardHeader, Dialog, Empty, ErrorBox, Field, Input, PageHeader, Select, Spinner, Table, Tabs, Td, Th } from "@/components/ui";
import { dateTime } from "@/lib/format";

type Settings = {
  company_name: string; hours_per_day: number; cycles_per_day: number; remind_days: number; labor_rate: number; public_base_url: string;
  backup_dir: string; backup_keep_days: number; backup_hour: number; mail_enabled: string; mail_digest_hour: number;
};

export default function SettingsPage() {
  const { can } = useAuth();
  const canSet = can("setting.manage");
  const canBackup = can("backup.manage");
  const [tab, setTab] = useState<"general" | "backup">(canSet ? "general" : "backup");
  if (!canSet && !canBackup) return <ErrorBox message="Bạn không có quyền vào trang cài đặt" />;
  const tabs = [
    ...(canSet ? [{ key: "general" as const, label: "Thông số chung" }] : []),
    ...(canBackup ? [{ key: "backup" as const, label: "Sao lưu – phục hồi" }] : []),
  ];
  return (
    <div>
      <PageHeader title="Cài đặt – sao lưu" />
      <Tabs tabs={tabs} value={tab} onChange={setTab} />
      {tab === "general" ? <General /> : <Backup />}
    </div>
  );
}

const MB = (n: number) => `${(n / 1024 / 1024).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} MB`;

function General() {
  const { can } = useAuth();
  const { data, error, loading, reload } = useFetch<{ settings: Settings; mailSender: string | null }>("/api/settings");
  const [mailBusy, setMailBusy] = useState<null | "test" | "digest">(null);
  const [v, setV] = useState<Settings | null>(null);
  const [busy, setBusy] = useState(false);
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (loading || !data) return <Spinner />;
  const s = v ?? data.settings;
  const set = (k: keyof Settings) => (e: { target: { value: string } }) => setV({ ...s, [k]: e.target.value });
  const save = async () => {
    setBusy(true);
    try {
      const r = await api<{ settings: Settings }>("/api/settings", { method: "PATCH", json: s });
      setV(r.settings);
      toast.success("Đã lưu cài đặt");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const mailTest = async (digest: boolean) => {
    setMailBusy(digest ? "digest" : "test");
    try {
      const r = await api<{ to?: string; sent?: number; people?: number }>(`/api/settings/test-mail${digest ? "?digest=1" : ""}`, { method: "POST" });
      toast.success(digest ? `Đã gửi ${r.sent}/${r.people} mail tổng hợp` : `Đã gửi mail thử tới ${r.to}. Anh mở hộp thư kiểm tra (xem cả mục Spam).`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setMailBusy(null);
    }
  };
  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Tên đơn vị" hint="In trên báo cáo, tem QR, lý lịch máy"><Input value={s.company_name} onChange={set("company_name")} /></Field>
          <Field label="Địa chỉ phần mềm trong mạng xưởng" hint="Dùng để in tem QR, ví dụ http://192.168.1.50:3000. Để trống thì lấy theo máy đang mở."><Input value={s.public_base_url} onChange={set("public_base_url")} placeholder="http://192.168.1.50:3000" /></Field>
          <Field label="Số giờ máy chạy mỗi ngày" hint="Dùng để tính giờ dừng máy và độ sẵn sàng"><Input type="number" min={1} max={24} value={s.hours_per_day} onChange={set("hours_per_day")} /></Field>
          <Field label="Số mẻ giặt mỗi ngày" hint="Dùng để ước tính số mẻ khi chưa ghi đồng hồ máy"><Input type="number" min={0} value={s.cycles_per_day} onChange={set("cycles_per_day")} /></Field>
          <Field label="Nhắc việc bảo trì trước (ngày)"><Input type="number" min={0} value={s.remind_days} onChange={set("remind_days")} /></Field>
          <Field label="Đơn giá công thợ (đồng/giờ)" hint="Dùng để tính chi phí nhân công khi sửa chữa"><Input type="number" min={0} value={s.labor_rate} onChange={set("labor_rate")} /></Field>
        </div>
      </Card>
      <Card className="p-4">
        <h3 className="mb-3 font-semibold text-navy-900">Sao lưu tự động</h3>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Thư mục sao lưu" className="sm:col-span-3" hint="Nên chọn 1 thư mục nằm trong Google Drive trên máy (ví dụ G:\My Drive\559-sao-luu) để bản sao lưu tự lên Drive. Để trống thì lưu ở thư mục backups cạnh phần mềm.">
            <Input value={s.backup_dir} onChange={set("backup_dir")} placeholder="G:\My Drive\559-sao-luu" />
          </Field>
          <Field label="Giờ sao lưu mỗi đêm (0–23)" hint="Nếu máy tắt đúng giờ này, lần bật máy sau sẽ tự sao lưu bù"><Input type="number" min={0} max={23} value={s.backup_hour} onChange={set("backup_hour")} /></Field>
          <Field label="Giữ bản sao lưu trong (ngày)" hint="Bản cũ hơn sẽ tự xoá, luôn giữ ít nhất 3 bản"><Input type="number" min={1} value={s.backup_keep_days} onChange={set("backup_keep_days")} /></Field>
        </div>
      </Card>
      <Card className="p-4">
        <h3 className="mb-1 font-semibold text-navy-900">Thông báo qua mail</h3>
        <p className="mb-3 text-sm text-slate-600">
          Phiếu sửa chữa mới, chờ nghiệm thu, chờ vật tư, kế hoạch chờ duyệt: gửi mail ngay. Mỗi sáng gửi 1 mail tổng hợp việc bảo trì sắp đến hạn / quá hạn, phiếu chưa xong, vật tư sắp hết cho đúng người.
          Người nhận phải có email trong mục Người dùng – phân quyền.
        </p>
        <div className={`mb-3 rounded-lg border p-3 text-sm ${data.mailSender ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-800"}`}>
          {data.mailSender ? <>Tài khoản gửi mail: <b>{data.mailSender}</b></> : <>Chưa cài tài khoản gửi mail. Trên máy xưởng chạy <b>may-xuong\CAI-MAIL.bat</b> để cài (cần mật khẩu ứng dụng của Gmail).</>}
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Gửi mail thông báo">
            <Select value={String(s.mail_enabled)} onChange={set("mail_enabled")}><option value="1">Bật</option><option value="0">Tắt</option></Select>
          </Field>
          <Field label="Giờ gửi mail tổng hợp mỗi sáng (0–23)" hint="Máy tắt đúng giờ này thì lần bật máy sau sẽ gửi bù"><Input type="number" min={0} max={23} value={s.mail_digest_hour} onChange={set("mail_digest_hour")} /></Field>
        </div>
        {data.mailSender && (
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="secondary" loading={mailBusy === "test"} onClick={() => mailTest(false)}><Mail className="h-4 w-4" /> Gửi mail thử cho tôi</Button>
            <Button variant="secondary" loading={mailBusy === "digest"} onClick={() => mailTest(true)}><Send className="h-4 w-4" /> Gửi mail tổng hợp ngay</Button>
          </div>
        )}
      </Card>
      {can("setting.manage") && <div className="flex justify-end"><Button onClick={save} loading={busy}><Save className="h-4 w-4" /> Lưu cài đặt</Button></div>}
    </div>
  );
}

type BackupData = {
  status: { dir: string; lastAt: string | null; lastFile: string | null; lastError: string | null; lastSize: number | null; running: boolean };
  files: { name: string; size: number; createdAt: string }[];
  keepDays: number; hour: number; stale: boolean;
};

function Backup() {
  const { data, error, loading, reload } = useFetch<BackupData>("/api/backups");
  const [busy, setBusy] = useState(false);
  const [restore, setRestore] = useState<string | null>(null);
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (loading || !data) return <Spinner />;
  const st = data.status;
  const ok = !data.stale && !st.lastError;
  const run = async () => {
    setBusy(true);
    try {
      const r = await api<{ file: string; filesCopied: number }>("/api/backups", { method: "POST" });
      toast.success(`Đã sao lưu ${r.file}${r.filesCopied ? `, chép thêm ${r.filesCopied} file đính kèm` : ""}`);
      reload();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-4">
      <Card className={ok ? "border-emerald-200 bg-emerald-50/50 p-4" : "border-amber-200 bg-amber-50/50 p-4"}>
        <div className="flex flex-wrap items-start gap-3">
          {ok ? <CheckCircle2 className="h-6 w-6 text-emerald-600" /> : <AlertTriangle className="h-6 w-6 text-amber-600" />}
          <div className="min-w-0 flex-1 text-sm">
            <div className="font-semibold text-navy-900">
              {st.lastAt ? `Lần sao lưu gần nhất: ${dateTime(st.lastAt)}${st.lastSize ? ` (${MB(st.lastSize)})` : ""}` : "Chưa sao lưu lần nào"}
            </div>
            {st.lastError && <div className="mt-1 text-red-700">Lần sao lưu gần đây bị lỗi: {st.lastError}</div>}
            {!ok && !st.lastError && st.lastAt && <div className="mt-1 text-amber-800">Đã hơn 1 ngày chưa sao lưu. Anh kiểm tra máy chạy phần mềm có bật không.</div>}
            <div className="mt-1 flex items-center gap-1 break-all text-slate-600"><HardDrive className="h-4 w-4 shrink-0" /> {st.dir}</div>
            <div className="mt-1 text-slate-500">Tự sao lưu mỗi ngày lúc {data.hour} giờ, giữ {data.keepDays} ngày. Ảnh và tài liệu đính kèm được chép vào cùng thư mục.</div>
          </div>
          <Button onClick={run} loading={busy || st.running}><CloudUpload className="h-4 w-4" /> Sao lưu ngay</Button>
        </div>
      </Card>
      <Card>
        <CardHeader title="Các bản sao lưu" sub="Mới nhất ở trên" />
        {!data.files.length ? <Empty text="Chưa có bản sao lưu nào" /> : (
          <Table>
            <thead><tr><Th>Bản sao lưu</Th><Th>Thời gian</Th><Th className="text-right">Dung lượng</Th><Th /></tr></thead>
            <tbody>
              {data.files.map((f) => (
                <tr key={f.name}>
                  <Td className="font-mono text-xs">{f.name}</Td>
                  <Td>{dateTime(f.createdAt)}</Td>
                  <Td className="text-right">{MB(f.size)}</Td>
                  <Td className="whitespace-nowrap text-right">
                    <Button size="sm" variant="ghost" onClick={() => download(`/api/backups/${f.name}`, f.name).catch((e) => toast.error(e.message))}><Download className="h-4 w-4" /> Tải về</Button>
                    <Button size="sm" variant="ghost" className="text-red-600" onClick={() => setRestore(f.name)}><RotateCcw className="h-4 w-4" /> Phục hồi</Button>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      {restore && <RestoreDialog name={restore} onClose={() => setRestore(null)} />}
    </div>
  );
}

function RestoreDialog({ name, onClose }: { name: string; onClose: () => void }) {
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      const r = await api<{ rows: number; filesCopied: number; backupBefore: string }>("/api/backups/restore", { method: "POST", json: { name, confirm } });
      toast.success(`Đã phục hồi ${r.rows.toLocaleString("vi-VN")} dòng dữ liệu. Dữ liệu cũ đã được lưu ở bản ${r.backupBefore}.`);
      setTimeout(() => window.location.reload(), 1500);
    } catch (e) {
      toast.error((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title="Phục hồi dữ liệu"
      footer={<><Button variant="secondary" onClick={onClose} disabled={busy}>Huỷ</Button><Button variant="danger" onClick={go} loading={busy} disabled={confirm.trim().toUpperCase() !== "PHUC HOI"}>Phục hồi</Button></>}
    >
      <div className="space-y-3 text-sm">
        <p>Toàn bộ dữ liệu hiện tại sẽ được thay bằng dữ liệu trong bản <b>{name}</b>.</p>
        <p>Trước khi thay, phần mềm tự sao lưu dữ liệu hiện tại để có thể quay lại. Mọi người đang dùng phần mềm có thể phải đăng nhập lại.</p>
        <Field label="Gõ PHUC HOI để xác nhận"><Input value={confirm} onChange={(e) => setConfirm(e.target.value)} autoFocus /></Field>
      </div>
    </Dialog>
  );
}
