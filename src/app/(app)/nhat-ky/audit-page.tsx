"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { qs, useFetch } from "@/lib/client";
import { useAuth } from "@/components/auth-provider";
import { useOptions } from "@/components/shared";
import { Badge, Button, Card, Dialog, Empty, ErrorBox, Input, PageHeader, Pagination, Select, Spinner, Table, Td, Th } from "@/components/ui";
import { dateTime } from "@/lib/format";

type Log = {
  id: string; action: string; entityType: string | null; entityId: string | null; description: string | null; oldData: unknown; newData: unknown;
  ip: string | null; createdAt: string; user: { fullName: string; username: string } | null;
};
type Data = { total: number; page: number; pageSize: number; items: Log[]; actions: string[]; entityTypes: string[] };

// Tên dễ hiểu cho từng loại thao tác (loại nào chưa có thì hiện mã gốc)
const VERB: Record<string, [string, string]> = {
  CREATE: ["Thêm", "green"], UPDATE: ["Sửa", "blue"], DELETE: ["Xoá", "red"], IMPORT: ["Nhập file", "purple"], LOGIN: ["Đăng nhập", "slate"],
  LOGOUT: ["Đăng xuất", "slate"], RUN: ["Chạy", "slate"], RESTORE: ["Phục hồi", "red"], STATUS: ["Đổi trạng thái", "amber"], APPROVE: ["Duyệt", "green"],
};
const THING: Record<string, string> = {
  Asset: "Tài sản", Tool: "Công cụ dụng cụ", SparePart: "Vật tư", RepairRequest: "Phiếu sửa chữa", MaintenanceTask: "Việc bảo trì", MaintenancePlan: "Kế hoạch bảo trì",
  MaintenanceCost: "Chi phí", Budget: "Ngân sách", User: "Người dùng", Role: "Vai trò", Setting: "Cài đặt", Backup: "Sao lưu", Attachment: "File đính kèm",
  InventoryTransaction: "Nhập – xuất kho", Supplier: "Nhà cung cấp", Department: "Bộ phận", Location: "Vị trí", AssetCategory: "Nhóm tài sản", ChecklistTemplate: "Mẫu kiểm tra",
};
function verb(action: string) {
  const k = Object.keys(VERB).find((v) => action.endsWith(v) || action.includes(`_${v}`));
  return k ? VERB[k] : [action, "slate"];
}

export default function AuditPage() {
  const sp = useSearchParams();
  const router = useRouter();
  const { can } = useAuth();
  const opts = useOptions("users");
  const init = (k: string) => sp.get(k) ?? "";
  const [q, setQ] = useState(init("q"));
  const [f, setF] = useState({ q: init("q"), userId: init("userId"), action: init("action"), entityType: init("entityType"), from: init("from"), to: init("to"), page: Number(sp.get("page") ?? 1) });
  useEffect(() => {
    router.replace(`/nhat-ky${qs({ ...f, page: f.page > 1 ? f.page : undefined })}`, { scroll: false });
  }, [f, router]);
  const { data, error, loading, reload } = useFetch<Data>(`/api/audit${qs({ ...f, pageSize: 30 })}`);
  const set = (k: keyof typeof f, v: string | number) => setF((x) => ({ ...x, [k]: v, page: k === "page" ? Number(v) : 1 }));
  const [open, setOpen] = useState<Log | null>(null);

  if (!can("audit.view")) return <ErrorBox message="Bạn không có quyền xem nhật ký thao tác" />;
  return (
    <div>
      <PageHeader title="Nhật ký thao tác" sub="Ai đã làm gì trên phần mềm, lúc nào. Bấm vào một dòng để xem dữ liệu trước và sau khi sửa." />
      <Card className="mb-4 p-3">
        <div className="flex flex-wrap gap-2">
          <form className="flex w-full gap-2 sm:w-72" onSubmit={(e) => { e.preventDefault(); set("q", q.trim()); }}>
            <Input placeholder="Tìm theo nội dung, mã…" value={q} onChange={(e) => setQ(e.target.value)} />
            <Button type="submit" variant="secondary" aria-label="Tìm"><Search className="h-4 w-4" /></Button>
          </form>
          <Select className="w-full sm:w-48" value={f.userId} onChange={(e) => set("userId", e.target.value)}>
            <option value="">Mọi người</option>
            {opts.users?.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
          </Select>
          <Select className="w-full sm:w-44" value={f.entityType} onChange={(e) => set("entityType", e.target.value)}>
            <option value="">Mọi đối tượng</option>
            {data?.entityTypes.map((t) => <option key={t} value={t}>{THING[t] ?? t}</option>)}
          </Select>
          <Select className="w-full sm:w-48" value={f.action} onChange={(e) => set("action", e.target.value)}>
            <option value="">Mọi thao tác</option>
            {data?.actions.map((a) => <option key={a} value={a}>{a}</option>)}
          </Select>
          <label className="flex items-center gap-1 text-sm">Từ <Input type="date" className="w-40" value={f.from} onChange={(e) => set("from", e.target.value)} /></label>
          <label className="flex items-center gap-1 text-sm">đến <Input type="date" className="w-40" value={f.to} onChange={(e) => set("to", e.target.value)} /></label>
        </div>
      </Card>
      <Card>
        {error ? <div className="p-4"><ErrorBox message={error} onRetry={reload} /></div> : loading && !data ? <Spinner /> : !data?.items.length ? <Empty text="Không có thao tác nào" /> : (
          <>
            <Table>
              <thead><tr><Th>Thời gian</Th><Th>Người làm</Th><Th>Thao tác</Th><Th>Đối tượng</Th><Th>Nội dung</Th></tr></thead>
              <tbody>
                {data.items.map((l) => {
                  const [label, color] = verb(l.action);
                  return (
                    <tr key={l.id} className="cursor-pointer hover:bg-slate-50" onClick={() => setOpen(l)}>
                      <Td className="whitespace-nowrap">{dateTime(l.createdAt)}</Td>
                      <Td>{l.user?.fullName ?? <span className="text-slate-400">Hệ thống</span>}</Td>
                      <Td><Badge color={color}>{label}</Badge></Td>
                      <Td className="whitespace-nowrap text-slate-600">{l.entityType ? THING[l.entityType] ?? l.entityType : "—"}</Td>
                      <Td>{l.description ?? l.action}</Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={(p) => set("page", p)} />
          </>
        )}
      </Card>
      {open && <LogDialog log={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function LogDialog({ log, onClose }: { log: Log; onClose: () => void }) {
  const o = (log.oldData ?? {}) as Record<string, unknown>;
  const n = (log.newData ?? {}) as Record<string, unknown>;
  const isObj = (v: unknown) => v != null && typeof v === "object" && !Array.isArray(v);
  const keys = isObj(log.oldData) || isObj(log.newData) ? [...new Set([...Object.keys(isObj(o) ? o : {}), ...Object.keys(isObj(n) ? n : {})])] : [];
  const show = (v: unknown) => (v == null || v === "" ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v));
  return (
    <Dialog open wide onClose={onClose} title={log.description ?? log.action} footer={<Button variant="secondary" onClick={onClose}>Đóng</Button>}>
      <div className="mb-3 grid gap-1 text-sm text-slate-600 sm:grid-cols-2">
        <div>Thời gian: {dateTime(log.createdAt)}</div>
        <div>Người làm: {log.user ? `${log.user.fullName} (${log.user.username})` : "Hệ thống"}</div>
        <div>Mã thao tác: {log.action}</div>
        <div>Máy truy cập: {log.ip ?? "—"}</div>
      </div>
      {keys.length ? (
        <Table>
          <thead><tr><Th>Mục</Th><Th>Trước</Th><Th>Sau</Th></tr></thead>
          <tbody>
            {keys.map((k) => {
              const a = show(o[k]);
              const b = show(n[k]);
              const changed = log.oldData != null && log.newData != null && a !== b;
              return (
                <tr key={k} className={changed ? "bg-amber-50" : ""}>
                  <Td className="whitespace-nowrap font-medium">{k}</Td>
                  <Td className="max-w-xs break-words text-slate-600">{a}</Td>
                  <Td className="max-w-xs break-words">{b}</Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      ) : (
        <pre className="max-h-96 overflow-auto rounded bg-slate-50 p-3 text-xs">{JSON.stringify({ truoc: log.oldData, sau: log.newData }, null, 2)}</pre>
      )}
    </Dialog>
  );
}
