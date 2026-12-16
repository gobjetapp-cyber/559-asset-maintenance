"use client";
import { useState } from "react";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api, useFetch } from "@/lib/client";
import { useAuth } from "@/components/auth-provider";
import { Badge, Button, Card, Dialog, Empty, ErrorBox, Field, Input, PageHeader, Spinner, Table, Tabs, Td, Textarea, Th } from "@/components/ui";
import ChecklistTemplates from "./checklist-templates";

type FieldDef = { key: string; label: string; required?: boolean; type?: "text" | "textarea" | "number" };
const DEFS: Record<string, { label: string; fields: FieldDef[]; columns: string[] }> = {
  categories: {
    label: "Nhóm tài sản",
    fields: [
      { key: "code", label: "Mã nhóm", required: true },
      { key: "name", label: "Tên nhóm", required: true },
      { key: "sortOrder", label: "Thứ tự hiển thị", type: "number" },
      { key: "description", label: "Mô tả", type: "textarea" },
    ],
    columns: ["code", "name", "description"],
  },
  locations: {
    label: "Vị trí",
    fields: [
      { key: "code", label: "Mã vị trí", required: true },
      { key: "name", label: "Tên vị trí", required: true },
      { key: "description", label: "Mô tả", type: "textarea" },
    ],
    columns: ["code", "name", "description"],
  },
  departments: {
    label: "Bộ phận",
    fields: [
      { key: "code", label: "Mã bộ phận", required: true },
      { key: "name", label: "Tên bộ phận", required: true },
    ],
    columns: ["code", "name"],
  },
  suppliers: {
    label: "Nhà cung cấp",
    fields: [
      { key: "code", label: "Mã NCC", required: true },
      { key: "name", label: "Tên nhà cung cấp", required: true },
      { key: "contactName", label: "Người liên hệ" },
      { key: "phone", label: "Điện thoại" },
      { key: "email", label: "Email" },
      { key: "taxCode", label: "Mã số thuế" },
      { key: "address", label: "Địa chỉ", type: "textarea" },
      { key: "note", label: "Ghi chú", type: "textarea" },
    ],
    columns: ["code", "name", "contactName", "phone"],
  },
};
const COL_LABEL: Record<string, string> = { code: "Mã", name: "Tên", description: "Mô tả", contactName: "Liên hệ", phone: "Điện thoại" };

type TabKey = "categories" | "locations" | "departments" | "suppliers" | "checklists";

export default function CatalogPage() {
  const { can } = useAuth();
  const [tab, setTab] = useState<TabKey>("categories");
  if (!can("catalog.manage")) return <ErrorBox message="Bạn không có quyền quản lý danh mục" />;
  return (
    <div>
      <PageHeader title="Danh mục" sub="Nhóm tài sản, vị trí, bộ phận, nhà cung cấp, mẫu checklist bảo trì" />
      <Tabs<TabKey>
        value={tab}
        onChange={setTab}
        tabs={[
          { key: "categories", label: "Nhóm tài sản" },
          { key: "locations", label: "Vị trí" },
          { key: "departments", label: "Bộ phận" },
          { key: "suppliers", label: "Nhà cung cấp" },
          { key: "checklists", label: "Mẫu checklist" },
        ]}
      />
      {tab === "checklists" ? <ChecklistTemplates /> : <CatalogTable key={tab} type={tab} />}
    </div>
  );
}

function CatalogTable({ type }: { type: Exclude<TabKey, "checklists"> }) {
  const def = DEFS[type];
  const { data, error, loading, reload } = useFetch<{ items: Record<string, unknown>[] }>(`/api/catalog/${type}`);
  const [edit, setEdit] = useState<Record<string, unknown> | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!edit) return;
    setBusy(true);
    try {
      const body: Record<string, unknown> = {};
      for (const f of def.fields) body[f.key] = edit[f.key] ?? "";
      body.isActive = edit.isActive ?? true;
      if (edit.id) await api(`/api/catalog/${type}/${edit.id}`, { method: "PATCH", json: body });
      else await api(`/api/catalog/${type}`, { method: "POST", json: body });
      toast.success("Đã lưu");
      setEdit(null);
      reload();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function remove(item: Record<string, unknown>) {
    if (!confirm(`Xóa “${item.name}”?`)) return;
    try {
      await api(`/api/catalog/${type}/${item.id}`, { method: "DELETE" });
      toast.success("Đã xóa");
      reload();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <Card>
      <div className="flex justify-end border-b border-slate-100 p-3">
        <Button onClick={() => setEdit({ isActive: true })}>
          <Plus className="h-4 w-4" /> Thêm {def.label.toLowerCase()}
        </Button>
      </div>
      {error && <ErrorBox message={error} />}
      {loading && !data ? <Spinner /> : !data?.items.length ? <Empty /> : (
        <Table>
          <thead>
            <tr>
              {def.columns.map((c) => <Th key={c}>{COL_LABEL[c]}</Th>)}
              <Th>Trạng thái</Th>
              <Th className="w-24" />
            </tr>
          </thead>
          <tbody>
            {data.items.map((it) => (
              <tr key={String(it.id)} className="hover:bg-slate-50">
                {def.columns.map((c) => <Td key={c} className={c === "code" ? "font-medium" : ""}>{String(it[c] ?? "—")}</Td>)}
                <Td>{it.isActive ? <Badge color="green">Đang dùng</Badge> : <Badge color="zinc">Ngừng dùng</Badge>}</Td>
                <Td>
                  <div className="flex gap-1">
                    <Button size="icon" variant="ghost" onClick={() => setEdit(it)} aria-label="Sửa"><Pencil className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" className="text-red-600" onClick={() => remove(it)} aria-label="Xóa"><Trash2 className="h-4 w-4" /></Button>
                  </div>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <Dialog
        open={!!edit}
        onClose={() => setEdit(null)}
        title={edit?.id ? `Sửa ${def.label.toLowerCase()}` : `Thêm ${def.label.toLowerCase()}`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setEdit(null)}>Hủy</Button>
            <Button loading={busy} onClick={save}>Lưu</Button>
          </>
        }
      >
        {edit && (
          <div className="grid gap-3 sm:grid-cols-2">
            {def.fields.map((f) => (
              <Field key={f.key} label={f.label} required={f.required} className={f.type === "textarea" ? "sm:col-span-2" : ""}>
                {f.type === "textarea" ? (
                  <Textarea value={String(edit[f.key] ?? "")} onChange={(e) => setEdit({ ...edit, [f.key]: e.target.value })} />
                ) : (
                  <Input type={f.type === "number" ? "number" : "text"} value={String(edit[f.key] ?? "")} onChange={(e) => setEdit({ ...edit, [f.key]: e.target.value })} />
                )}
              </Field>
            ))}
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input type="checkbox" checked={edit.isActive !== false} onChange={(e) => setEdit({ ...edit, isActive: e.target.checked })} />
              Đang dùng (bỏ chọn để ẩn khỏi danh sách chọn)
            </label>
          </div>
        )}
      </Dialog>
    </Card>
  );
}
