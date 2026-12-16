"use client";
// Thành phần dùng chung giữa các phân hệ: danh sách chọn, file đính kèm, xác nhận
import { useRef, useState, type ReactNode } from "react";
import { FileText, Paperclip, Trash2, Upload, Film } from "lucide-react";
import { toast } from "sonner";
import { api, shrinkImage, useFetch } from "@/lib/client";
import { Button, Dialog, Textarea } from "./ui";
import { dateTime } from "@/lib/format";

export type Opt = { id: number; code?: string; name: string };
export type Options = {
  categories?: Opt[];
  locations?: Opt[];
  departments?: Opt[];
  suppliers?: Opt[];
  users?: { id: number; fullName: string; role: { code: string; name: string } }[];
  assets?: { id: number; code: string; name: string; status: string; categoryId: number }[];
  spareParts?: { id: number; code: string; name: string; unit: string; quantityOnHand: string; unitPrice: string; minQuantity: string; trackLife: boolean }[];
  templates?: { id: number; name: string; categoryId: number | null }[];
};

export function useOptions(only: string) {
  return useFetch<Options>(`/api/options?only=${only}`).data ?? ({} as Options);
}

export type AttachmentItem = { id: number; fileName: string; mimeType: string; size: number; createdAt: string; entityType: string };

export function Attachments({
  entityType,
  entityId,
  items,
  canEdit,
  onChange,
  title,
  accept = "image/*,video/*,application/pdf,.doc,.docx,.xls,.xlsx",
  capture,
}: {
  entityType: string;
  entityId: number;
  items: AttachmentItem[];
  canEdit: boolean;
  onChange: () => void;
  title?: string;
  accept?: string;
  capture?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const list = items.filter((i) => i.entityType === entityType);

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("entityType", entityType);
      fd.set("entityId", String(entityId));
      for (const f of Array.from(files)) fd.append("files", await shrinkImage(f));
      await api("/api/attachments", { method: "POST", body: fd });
      toast.success(`Đã tải lên ${files.length} file`);
      onChange();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }
  async function remove(id: number) {
    if (!confirm("Xóa file này?")) return;
    try {
      await api(`/api/attachments/${id}`, { method: "DELETE" });
      toast.success("Đã xóa file");
      onChange();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <div>
      {(title || canEdit) && (
        <div className="mb-2 flex items-center justify-between gap-2">
          {title && <div className="text-sm font-semibold text-slate-700">{title}</div>}
          {canEdit && (
            <>
              <input ref={input} type="file" multiple accept={accept} capture={capture ? "environment" : undefined} className="hidden" onChange={(e) => upload(e.target.files)} />
              <Button size="sm" variant="secondary" loading={busy} onClick={() => input.current?.click()}>
                <Upload className="h-4 w-4" /> Thêm file
              </Button>
            </>
          )}
        </div>
      )}
      {list.length === 0 ? (
        <p className="text-sm text-slate-400">Chưa có file</p>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
          {list.map((a) => (
            <div key={a.id} className="group relative overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
              <a href={`/api/attachments/${a.id}`} target="_blank" rel="noreferrer" className="block">
                {a.mimeType.startsWith("image/") ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/api/attachments/${a.id}`} alt={a.fileName} className="h-28 w-full object-cover" loading="lazy" />
                ) : (
                  <div className="flex h-28 items-center justify-center text-slate-400">
                    {a.mimeType.startsWith("video/") ? <Film className="h-10 w-10" /> : <FileText className="h-10 w-10" />}
                  </div>
                )}
                <div className="truncate px-2 py-1 text-xs text-slate-600" title={a.fileName}>
                  <Paperclip className="mr-1 inline h-3 w-3" />
                  {a.fileName}
                </div>
                <div className="px-2 pb-1 text-[10px] text-slate-400">{dateTime(a.createdAt)}</div>
              </a>
              {canEdit && (
                <button
                  onClick={() => remove(a.id)}
                  className="absolute right-1 top-1 rounded bg-white/90 p-1 text-red-600 opacity-100 shadow sm:opacity-0 sm:group-hover:opacity-100"
                  aria-label="Xóa file"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Hộp thoại hỏi lý do (hủy, ngoại lệ, từ chối…) */
export function ReasonDialog({
  open,
  title,
  label,
  confirmText,
  danger,
  required = true,
  onClose,
  onConfirm,
  children,
}: {
  open: boolean;
  title: string;
  label: string;
  confirmText: string;
  danger?: boolean;
  required?: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<void>;
  children?: ReactNode;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Đóng
          </Button>
          <Button
            variant={danger ? "danger" : "primary"}
            loading={busy}
            disabled={required && !reason.trim()}
            onClick={async () => {
              setBusy(true);
              try {
                await onConfirm(reason.trim());
                setReason("");
              } finally {
                setBusy(false);
              }
            }}
          >
            {confirmText}
          </Button>
        </>
      }
    >
      {children}
      <label className="block text-sm font-medium text-slate-700">
        {label}
        {required && <span className="text-red-600"> *</span>}
      </label>
      <Textarea className="mt-1" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
    </Dialog>
  );
}
