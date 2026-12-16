"use client";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { FileSpreadsheet } from "lucide-react";
import { api } from "@/lib/client";
import { Badge, Button, Dialog, Field, Input, Table, Td, Th } from "./ui";

type Row = { employeeCode: string; fullName: string; jobTitle: string; section: string; roleName: string; username: string; action: "create" | "update" | "same"; currentRole: string | null };
type Preview = {
  summary: { sheet: string; total: number; relevant: number; create: number; update: number; same: number; deactivate: number; skipped: number };
  rows: Row[];
  deactivate: { username: string; fullName: string }[];
};

/** Nhập nhân sự từ file "Báo cáo nhân sự": xem trước rồi mới áp dụng */
export function StaffImportDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [deactivate, setDeactivate] = useState(true);
  const [password, setPassword] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);

  async function send(f: File, apply: boolean) {
    const fd = new FormData();
    fd.set("file", f);
    fd.set("apply", apply ? "1" : "0");
    fd.set("deactivateMissing", deactivate ? "1" : "0");
    fd.set("password", password);
    return api<Preview & { ok?: boolean }>("/api/users/import", { method: "POST", body: fd });
  }
  async function pick(f: File | null) {
    if (!f) return;
    setFile(f);
    setBusy(true);
    try {
      setPreview(await send(f, false));
    } catch (e) {
      toast.error((e as Error).message);
      setPreview(null);
    } finally {
      setBusy(false);
    }
  }
  async function apply() {
    if (!file) return;
    setBusy(true);
    try {
      const r = await send(file, true);
      toast.success(`Đã nhập: thêm ${r.summary.create}, cập nhật ${r.summary.update}, khóa ${r.summary.deactivate} tài khoản`);
      onClose();
      onDone();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const s = preview?.summary;
  const changes = preview ? preview.rows.filter((r) => r.action !== "same") : [];

  return (
    <Dialog open wide onClose={onClose} title="Nhập nhân sự từ file Excel"
      footer={<><Button variant="secondary" onClick={onClose}>Đóng</Button>
        <Button loading={busy} disabled={!preview || (s!.create > 0 && password.length < 8) || (s!.create + s!.update + (deactivate ? preview.deactivate.length : 0) === 0)} onClick={apply}>Áp dụng</Button></>}>
      <div className="space-y-3 text-sm">
        <p className="text-slate-600">
          Chọn file <b>Báo cáo nhân sự</b> (có cột MSNV, Họ Tên, Chức danh). Hệ thống tự chọn người liên quan theo chức danh:
          Quản lý xưởng, Phó quản lý xưởng, Trưởng/Phụ trách kỹ thuật, Phó Giám đốc → <b>Quản lý xưởng</b>; Phụ trách ca, NV kỹ thuật → <b>Nhân viên bảo trì</b>;
          bộ phận Giặt, Ủi quấn, Checker – Kiểm khăn, Đồ khách – Đồng phục → <b>Nhân viên vận hành</b>. Tên đăng nhập = <b>nv + mã số nhân viên</b> (ví dụ nv185).
        </p>
        <input ref={input} type="file" accept=".xlsx" className="hidden" onChange={(e) => { pick(e.target.files?.[0] ?? null); e.target.value = ""; }} />
        <Button variant="secondary" loading={busy && !preview} onClick={() => input.current?.click()}><FileSpreadsheet className="h-4 w-4" /> {file ? file.name : "Chọn file Excel"}</Button>
        {s && (
          <>
            <div className="flex flex-wrap gap-2">
              <Badge color="slate">Sheet “{s.sheet}”: {s.total} người</Badge>
              <Badge color="blue">Liên quan: {s.relevant}</Badge>
              <Badge color="green">Thêm mới: {s.create}</Badge>
              <Badge color="amber">Cập nhật: {s.update}</Badge>
              <Badge color="zinc">Không đổi: {s.same}</Badge>
              <Badge color="slate">Bỏ qua (văn phòng, giao nhận…): {s.skipped}</Badge>
            </div>
            <label className="flex items-center gap-2"><input type="checkbox" checked={deactivate} onChange={(e) => setDeactivate(e.target.checked)} />
              Khóa tài khoản người không còn trong danh sách ({preview.deactivate.length} người){preview.deactivate.length > 0 && `: ${preview.deactivate.map((d) => d.fullName).join(", ")}`}</label>
            {s.create > 0 && (
              <Field label="Mật khẩu ban đầu cho tài khoản mới" required hint="Ít nhất 8 ký tự, có chữ và số. Mỗi người phải tự đổi khi đăng nhập lần đầu.">
                <Input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
              </Field>
            )}
            {changes.length > 0 && (
              <div className="max-h-72 overflow-y-auto rounded-lg border border-slate-200">
                <Table>
                  <thead><tr><Th>MSNV</Th><Th>Họ tên</Th><Th>Chức danh</Th><Th>Vai trò</Th><Th>Tên đăng nhập</Th><Th /></tr></thead>
                  <tbody>
                    {changes.map((r) => (
                      <tr key={r.employeeCode}>
                        <Td>{r.employeeCode}</Td><Td>{r.fullName}</Td><Td>{r.jobTitle}</Td>
                        <Td>{r.currentRole ?? r.roleName}</Td><Td>{r.username}</Td>
                        <Td>{r.action === "create" ? <Badge color="green">Mới</Badge> : <Badge color="amber">Cập nhật</Badge>}</Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </div>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}
