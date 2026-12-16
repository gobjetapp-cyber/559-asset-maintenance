"use client";
import { useState } from "react";
import { FileSpreadsheet, Plus, Pencil, Search, ShieldCheck } from "lucide-react";
import { StaffImportDialog } from "@/components/staff-import-dialog";
import { toast } from "sonner";
import { api, useFetch } from "@/lib/client";
import { useAuth } from "@/components/auth-provider";
import { useOptions } from "@/components/shared";
import { Badge, Button, Card, CardHeader, Dialog, Empty, ErrorBox, Field, Input, PageHeader, Select, Spinner, Table, Tabs, Td, Th } from "@/components/ui";
import { dateTime } from "@/lib/format";

type U = {
  id: number; username: string; fullName: string; employeeCode: string | null; jobTitle: string | null; email: string | null; phone: string | null; isActive: boolean; lastLoginAt: string | null; lockedUntil: string | null;
  role: { id: number; code: string; name: string }; department: { id: number; name: string } | null;
};
type RoleData = {
  roles: { id: number; code: string; name: string; description: string | null; users: number; permissions: string[] }[];
  permissions: { id: number; code: string; name: string; module: string }[];
};

export default function UsersPage() {
  const { can } = useAuth();
  const [tab, setTab] = useState<"users" | "roles">(can("user.manage") ? "users" : "roles");
  if (!can("user.manage", "role.manage")) return <ErrorBox message="Bạn không có quyền vào trang này" />;
  return (
    <div>
      <PageHeader title="Người dùng – phân quyền" sub="Tài khoản đăng nhập và quyền theo vai trò" />
      <Tabs value={tab} onChange={setTab} tabs={[...(can("user.manage") ? [{ key: "users" as const, label: "Tài khoản" }] : []), { key: "roles" as const, label: "Phân quyền vai trò" }]} />
      {tab === "users" ? <UsersTab /> : <RolesTab />}
    </div>
  );
}

function UsersTab() {
  const { data, error, loading, reload } = useFetch<{ items: U[] }>("/api/users");
  const roles = useFetch<RoleData>("/api/roles").data?.roles ?? [];
  const opts = useOptions("departments");
  const [edit, setEdit] = useState<Record<string, string | boolean> | null>(null);
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const [q, setQ] = useState("");
  const [roleF, setRoleF] = useState("");
  const kw = q.trim().toLowerCase();
  const list = (data?.items ?? []).filter((u) => (!roleF || u.role.code === roleF) && (!kw || [u.username, u.fullName, u.employeeCode, u.jobTitle, u.department?.name].some((x) => x?.toLowerCase().includes(kw))));

  async function save() {
    if (!edit) return;
    setBusy(true);
    try {
      if (edit.id) {
        await api(`/api/users/${edit.id}`, {
          method: "PATCH",
          json: { fullName: edit.fullName, roleId: edit.roleId, departmentId: edit.departmentId, email: edit.email, phone: edit.phone, isActive: edit.isActive, newPassword: edit.password || undefined, unlock: edit.unlock },
        });
      } else {
        await api("/api/users", { method: "POST", json: edit });
      }
      toast.success("Đã lưu tài khoản");
      setEdit(null);
      reload();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input className="pl-9" placeholder="Tìm tên, mã NV, chức danh…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <Select className="w-full sm:w-48" value={roleF} onChange={(e) => setRoleF(e.target.value)}>
          <option value="">Mọi vai trò</option>
          {roles.map((r) => <option key={r.id} value={r.code}>{r.name} ({r.users})</option>)}
        </Select>
        <span className="text-sm text-slate-500">{list.length} tài khoản</span>
        <div className="flex-1" />
        <Button variant="secondary" onClick={() => setImporting(true)}><FileSpreadsheet className="h-4 w-4" /> Nhập từ danh sách nhân sự</Button>
        <Button onClick={() => setEdit({ username: "", fullName: "", roleId: "", departmentId: "", email: "", phone: "", password: "", isActive: true })}>
          <Plus className="h-4 w-4" /> Thêm tài khoản
        </Button>
      </div>
      {error && <ErrorBox message={error} />}
      {loading && !data ? <Spinner /> : !list.length ? <Empty /> : (
        <Table>
          <thead><tr><Th>Tên đăng nhập</Th><Th>Mã NV</Th><Th>Họ tên</Th><Th>Chức danh</Th><Th>Vai trò</Th><Th>Bộ phận</Th><Th>Điện thoại</Th><Th>Đăng nhập gần nhất</Th><Th>Trạng thái</Th><Th /></tr></thead>
          <tbody>
            {list.map((u) => (
              <tr key={u.id} className="hover:bg-slate-50">
                <Td className="font-medium">{u.username}</Td>
                <Td>{u.employeeCode ?? "—"}</Td>
                <Td>{u.fullName}</Td>
                <Td>{u.jobTitle ?? "—"}</Td>
                <Td>{u.role.name}</Td>
                <Td>{u.department?.name ?? "—"}</Td>
                <Td>{u.phone ?? "—"}</Td>
                <Td>{dateTime(u.lastLoginAt)}</Td>
                <Td>
                  {u.isActive ? <Badge color="green">Hoạt động</Badge> : <Badge color="zinc">Đã khóa</Badge>}
                  {u.lockedUntil && new Date(u.lockedUntil) > new Date() && <Badge color="red" className="ml-1">Tạm khóa do sai mật khẩu</Badge>}
                </Td>
                <Td>
                  <Button size="icon" variant="ghost" aria-label="Sửa" onClick={() => setEdit({
                    id: String(u.id), username: u.username, fullName: u.fullName, roleId: String(u.role.id), departmentId: u.department ? String(u.department.id) : "",
                    email: u.email ?? "", phone: u.phone ?? "", isActive: u.isActive, password: "", unlock: false,
                  })}><Pencil className="h-4 w-4" /></Button>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      {importing && <StaffImportDialog onClose={() => setImporting(false)} onDone={reload} />}
      <Dialog
        open={!!edit}
        onClose={() => setEdit(null)}
        title={edit?.id ? `Sửa tài khoản ${edit.username}` : "Thêm tài khoản"}
        footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Hủy</Button><Button loading={busy} onClick={save}>Lưu</Button></>}
      >
        {edit && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Tên đăng nhập" required={!edit.id}>
              <Input value={String(edit.username)} disabled={!!edit.id} autoCapitalize="none" onChange={(e) => setEdit({ ...edit, username: e.target.value })} />
            </Field>
            <Field label="Họ tên" required><Input value={String(edit.fullName)} onChange={(e) => setEdit({ ...edit, fullName: e.target.value })} /></Field>
            <Field label="Vai trò" required>
              <Select value={String(edit.roleId)} onChange={(e) => setEdit({ ...edit, roleId: e.target.value })}>
                <option value="">— Chọn —</option>
                {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </Select>
            </Field>
            <Field label="Bộ phận">
              <Select value={String(edit.departmentId)} onChange={(e) => setEdit({ ...edit, departmentId: e.target.value })}>
                <option value="">— Không —</option>
                {opts.departments?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </Select>
            </Field>
            <Field label="Điện thoại"><Input value={String(edit.phone)} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} /></Field>
            <Field label="Email"><Input value={String(edit.email)} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></Field>
            <Field
              label={edit.id ? "Đặt lại mật khẩu (để trống nếu không đổi)" : "Mật khẩu ban đầu"}
              required={!edit.id}
              hint="Ít nhất 8 ký tự, có chữ và số. Người dùng phải đổi khi đăng nhập lần đầu."
              className="sm:col-span-2"
            >
              <Input type="password" autoComplete="new-password" value={String(edit.password)} onChange={(e) => setEdit({ ...edit, password: e.target.value })} />
            </Field>
            {edit.id && (
              <>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!edit.isActive} onChange={(e) => setEdit({ ...edit, isActive: e.target.checked })} /> Cho phép đăng nhập</label>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!edit.unlock} onChange={(e) => setEdit({ ...edit, unlock: e.target.checked })} /> Mở khóa do nhập sai mật khẩu</label>
              </>
            )}
          </div>
        )}
      </Dialog>
    </Card>
  );
}

function RolesTab() {
  const { can } = useAuth();
  const { data, loading, reload } = useFetch<RoleData>("/api/roles");
  const [roleId, setRoleId] = useState<number | null>(null);
  const [perms, setPerms] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  if (loading && !data) return <Spinner />;
  if (!data) return null;
  const role = data.roles.find((r) => r.id === roleId) ?? data.roles[0];
  const current = perms ?? role.permissions;
  const modules = Array.from(new Set(data.permissions.map((p) => p.module)));
  const editable = can("role.manage");

  return (
    <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
      <Card className="h-fit">
        {data.roles.map((r) => (
          <button
            key={r.id}
            onClick={() => { setRoleId(r.id); setPerms(null); }}
            className={`flex w-full items-start gap-2 border-b border-slate-100 px-4 py-3 text-left last:border-0 ${r.id === role.id ? "bg-brand-50" : "hover:bg-slate-50"}`}
          >
            <ShieldCheck className="mt-0.5 h-4 w-4 text-brand-600" />
            <div>
              <div className="text-sm font-semibold">{r.name}</div>
              <div className="text-xs text-slate-500">{r.description}</div>
              <div className="text-xs text-slate-400">{r.users} tài khoản · {r.permissions.length} quyền</div>
            </div>
          </button>
        ))}
      </Card>
      <Card>
        <CardHeader
          title={`Quyền của vai trò: ${role.name}`}
          action={editable && (
            <Button size="sm" loading={busy} disabled={!perms} onClick={async () => {
              setBusy(true);
              try { await api(`/api/roles/${role.id}`, { method: "PUT", json: { permissions: current } }); toast.success("Đã lưu phân quyền"); setPerms(null); reload(); }
              catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
            }}>Lưu phân quyền</Button>
          )}
        />
        <div className="grid gap-4 p-4 md:grid-cols-2">
          {modules.map((m) => (
            <div key={m}>
              <div className="mb-1 text-sm font-semibold text-navy-900">{m}</div>
              {data.permissions.filter((p) => p.module === m).map((p) => (
                <label key={p.code} className="flex items-center gap-2 py-0.5 text-sm">
                  <input
                    type="checkbox"
                    disabled={!editable}
                    checked={current.includes(p.code)}
                    onChange={(e) => setPerms(e.target.checked ? [...current, p.code] : current.filter((c) => c !== p.code))}
                  />
                  {p.name}
                </label>
              ))}
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
