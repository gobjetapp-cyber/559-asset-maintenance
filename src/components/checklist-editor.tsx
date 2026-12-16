"use client";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Button, Input } from "./ui";

export type ChecklistItemInput = { content: string; standard: string; isRequired: boolean };

/** Sửa danh sách mục kiểm tra: thêm, xóa, đổi thứ tự, đánh dấu bắt buộc */
export function ChecklistEditor({ items, onChange }: { items: ChecklistItemInput[]; onChange: (v: ChecklistItemInput[]) => void }) {
  const upd = (i: number, patch: Partial<ChecklistItemInput>) => onChange(items.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    const c = [...items];
    [c[i], c[j]] = [c[j], c[i]];
    onChange(c);
  };
  return (
    <div className="space-y-2">
      {items.map((it, i) => (
        <div key={i} className="grid gap-2 rounded-lg border border-slate-200 p-2 sm:grid-cols-[2rem_1fr_1fr_auto]">
          <div className="hidden pt-2 text-center text-sm font-semibold text-slate-400 sm:block">{i + 1}</div>
          <Input placeholder="Hạng mục kiểm tra (ví dụ: Dây curoa)" value={it.content} onChange={(e) => upd(i, { content: e.target.value })} />
          <Input placeholder="Tiêu chuẩn / cách kiểm tra" value={it.standard} onChange={(e) => upd(i, { standard: e.target.value })} />
          <div className="flex items-center gap-1">
            <label className="mr-1 flex items-center gap-1 whitespace-nowrap text-xs">
              <input type="checkbox" checked={it.isRequired} onChange={(e) => upd(i, { isRequired: e.target.checked })} /> Bắt buộc
            </label>
            <Button size="icon" variant="ghost" onClick={() => move(i, -1)} aria-label="Lên"><ArrowUp className="h-4 w-4" /></Button>
            <Button size="icon" variant="ghost" onClick={() => move(i, 1)} aria-label="Xuống"><ArrowDown className="h-4 w-4" /></Button>
            <Button size="icon" variant="ghost" className="text-red-600" onClick={() => onChange(items.filter((_, j) => j !== i))} aria-label="Xóa mục">
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </div>
      ))}
      <Button variant="secondary" size="sm" onClick={() => onChange([...items, { content: "", standard: "", isRequired: true }])}>
        <Plus className="h-4 w-4" /> Thêm mục kiểm tra
      </Button>
    </div>
  );
}
