"use client";
import { useState } from "react";
import { Plus, Pencil, Trash2, ListChecks } from "lucide-react";
import { toast } from "sonner";
import { api, useFetch } from "@/lib/client";
import { useOptions } from "@/components/shared";
import { ChecklistEditor, type ChecklistItemInput } from "@/components/checklist-editor";
import { Badge, Button, Card, CardHeader, Dialog, Empty, Field, Input, Select, Spinner } from "@/components/ui";

type Tpl = {
  id: number; name: string; description: string | null; isActive: boolean; categoryId: number | null;
  category: { id: number; name: string } | null;
  items: { id: number; content: string; standard: string | null; isRequired: boolean }[];
};
type EditState = { id?: number; name: string; categoryId: string; description: string; isActive: boolean; items: ChecklistItemInput[] };

export default function ChecklistTemplates() {
  const { data, loading, reload } = useFetch<{ items: Tpl[] }>("/api/checklist-templates");
  const opts = useOptions("categories");
  const [edit, setEdit] = useState<EditState | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!edit) return;
    setBusy(true);
    try {
      const body = { ...edit, items: edit.items.filter((i) => i.content.trim()) };
      if (edit.id) await api(`/api/checklist-templates/${edit.id}`, { method: "PUT", json: body });
      else await api("/api/checklist-templates", { method: "POST", json: body });
      toast.success("Đã lưu mẫu checklist");
      setEdit(null);
      reload();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-600">Mẫu checklist theo loại máy. Khi lập kế hoạch bảo trì, chọn mẫu để sao chép rồi chỉnh riêng cho từng máy.</p>
        <Button onClick={() => setEdit({ name: "", categoryId: "", description: "", isActive: true, items: [{ content: "", standard: "", isRequired: true }] })}>
          <Plus className="h-4 w-4" /> Thêm mẫu
        </Button>
      </div>
      {loading && !data ? <Spinner /> : !data?.items.length ? <Empty /> : (
        <div className="grid gap-3 lg:grid-cols-2">
          {data.items.map((t) => (
            <Card key={t.id}>
              <CardHeader
                title={<span className="flex items-center gap-2"><ListChecks className="h-4 w-4 text-brand-600" />{t.name}</span>}
                sub={t.category?.name ?? "Dùng chung"}
                action={
                  <div className="flex gap-1">
                    {!t.isActive && <Badge color="zinc">Ngừng dùng</Badge>}
                    <Button size="icon" variant="ghost" aria-label="Sửa" onClick={() => setEdit({
                      id: t.id, name: t.name, categoryId: t.categoryId ? String(t.categoryId) : "", description: t.description ?? "", isActive: t.isActive,
                      items: t.items.map((i) => ({ content: i.content, standard: i.standard ?? "", isRequired: i.isRequired })),
                    })}><Pencil className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" className="text-red-600" aria-label="Xóa" onClick={async () => {
                      if (!confirm(`Xóa mẫu “${t.name}”? (Kế hoạch đã tạo từ mẫu không bị ảnh hưởng)`)) return;
                      try { await api(`/api/checklist-templates/${t.id}`, { method: "DELETE" }); toast.success("Đã xóa"); reload(); } catch (e) { toast.error((e as Error).message); }
                    }}><Trash2 className="h-4 w-4" /></Button>
                  </div>
                }
              />
              <ol className="list-decimal space-y-1 py-3 pl-9 pr-4 text-sm">
                {t.items.map((i) => (
                  <li key={i.id}>
                    <span className="font-medium">{i.content}</span>
                    {!i.isRequired && <span className="ml-1 text-xs text-slate-400">(không bắt buộc)</span>}
                    {i.standard && <span className="text-slate-500"> – {i.standard}</span>}
                  </li>
                ))}
              </ol>
            </Card>
          ))}
        </div>
      )}
      <Dialog
        open={!!edit}
        onClose={() => setEdit(null)}
        wide
        title={edit?.id ? "Sửa mẫu checklist" : "Thêm mẫu checklist"}
        footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Hủy</Button><Button loading={busy} onClick={save}>Lưu</Button></>}
      >
        {edit && (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Tên mẫu" required><Input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
              <Field label="Áp dụng cho nhóm máy">
                <Select value={edit.categoryId} onChange={(e) => setEdit({ ...edit, categoryId: e.target.value })}>
                  <option value="">Dùng chung</option>
                  {opts.categories?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
              </Field>
            </div>
            <ChecklistEditor items={edit.items} onChange={(items) => setEdit({ ...edit, items })} />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.isActive} onChange={(e) => setEdit({ ...edit, isActive: e.target.checked })} /> Đang dùng</label>
          </div>
        )}
      </Dialog>
    </div>
  );
}
