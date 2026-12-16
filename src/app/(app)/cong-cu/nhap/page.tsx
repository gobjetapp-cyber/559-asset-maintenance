"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, ArrowLeft, FileSpreadsheet, Upload } from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { Badge, Button, Card, CardHeader, ErrorBox, PageHeader, StatCard, StatusBadge, Table, Td, Th } from "@/components/ui";
import { api } from "@/lib/client";
import { TOOL_STATUS } from "@/lib/labels";
import { date, money, num } from "@/lib/format";

type Row = {
  key: string; name: string; section: string | null; unit: string | null; quantity: number; damagedQty: number; value: number | null; date: string | null; dateText: string | null;
  location: string | null; usedBy: string | null; condition: string | null; status: string; flags: string[]; action: "create" | "update";
};
type Preview = {
  sheets: string[];
  skipped: { sheet: string; name: string; reason: string }[];
  mismatched: { section: string; bookQty: number | null; bookValue: number | null; qty: number; value: number }[];
  matched: number;
  damagedListed: number;
  bySection: Record<string, { rows: number; qty: number; value: number }>;
  summary: { total: number; create: number; update: number; quantity: number; value: number; damaged: number; disposed: number; unused: number; flagged: number };
  rows: Row[];
};

export default function ImportToolsPage() {
  const { can } = useAuth();
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [only, setOnly] = useState<"all" | "flag" | "status">("all");

  if (!can("asset.create")) return <ErrorBox message="Bạn không có quyền thêm công cụ dụng cụ" />;

  const send = async (apply: boolean) => {
    if (!file) return;
    const fd = new FormData();
    fd.set("file", file);
    fd.set("apply", apply ? "1" : "0");
    setBusy(true);
    setError(null);
    try {
      if (apply) {
        const r = await api<{ created: number; updated: number }>("/api/tools/import", { method: "POST", body: fd });
        toast.success(`Đã nhập: thêm ${r.created} dòng, cập nhật ${r.updated} dòng`);
        router.push("/cong-cu");
      } else {
        setPreview(await api<Preview>("/api/tools/import", { method: "POST", body: fd }));
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const rows = preview?.rows.filter((r) => (only === "flag" ? r.flags.length > 0 : only === "status" ? r.status !== "IN_USE" || r.damagedQty > 0 : true)) ?? [];
  const s = preview?.summary;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Nhập công cụ dụng cụ"
        sub="Đọc biên bản kiểm kê CCDC và danh sách CCDC hư hỏng trong file Excel của xưởng. Xem trước rồi mới nhập. Nhập lại cùng file chỉ cập nhật số liệu theo sổ, giữ nguyên tình trạng đã sửa."
        actions={<Link href="/cong-cu"><Button variant="secondary"><ArrowLeft className="h-4 w-4" /> Về danh sách</Button></Link>}
      />

      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-300 px-4 py-3 text-sm hover:bg-slate-50">
            <FileSpreadsheet className="h-5 w-5 text-emerald-600" />
            <span>{file ? file.name : "Chọn file Excel (.xlsx)"}</span>
            <input type="file" accept=".xlsx" className="hidden" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setPreview(null); setError(null); }} />
          </label>
          <Button onClick={() => send(false)} disabled={!file} loading={busy && !preview}>Xem trước</Button>
          {preview && <Button variant="success" onClick={() => send(true)} loading={busy}><Upload className="h-4 w-4" /> Nhập {preview.summary.total} dòng</Button>}
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Đọc các sheet có chữ “CCDC” trong tên. Sheet có chữ “hư hỏng” được ghép vào biên bản kiểm kê theo tên và ngày đưa vào dùng; món nào không tìm thấy thì nhập riêng để không sót.
        </p>
        {error && <div className="mt-3"><ErrorBox message={error} /></div>}
      </Card>

      {preview && s && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatCard label="Số dòng" value={s.total} sub={`${s.create} thêm mới, ${s.update} cập nhật`} />
            <StatCard label="Tổng số lượng" value={num(s.quantity, 0)} />
            <StatCard label="Tổng thành tiền theo sổ" value={money(s.value)} />
            <StatCard label="Hư hỏng / thanh lý / không dùng" value={`${s.damaged} / ${s.disposed} / ${s.unused}`} tone="amber" />
          </div>

          <Card>
            <CardHeader title="Theo khu vực" sub={`Đọc từ sheet: ${preview.sheets.join(", ")}`} />
            <div className="flex flex-wrap gap-2 p-4">
              {Object.entries(preview.bySection).map(([k, v]) => (
                <Badge key={k} color="blue">{k}: {v.rows} dòng, {num(v.qty, 0)} món, {money(v.value)}</Badge>
              ))}
            </div>
          </Card>

          {(preview.mismatched.length > 0 || preview.skipped.length > 0 || s.flagged > 0) && (
            <Card className="border-amber-200 bg-amber-50/50">
              <CardHeader title={<span className="inline-flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-amber-600" /> Cần anh xem lại</span>} />
              <ul className="list-disc space-y-1 px-8 py-3 text-sm text-slate-700">
                <li>Danh sách hư hỏng có {preview.damagedListed} dòng: {preview.matched} dòng khớp với biên bản kiểm kê, {preview.damagedListed - preview.matched} dòng không thấy nên nhập riêng.</li>
                {preview.mismatched.map((m) => (
                  <li key={m.section}>
                    Khu “{m.section}”: dòng tổng trên sổ ghi {m.bookQty != null ? `${num(m.bookQty, 0)} món` : "—"}{m.bookValue != null && `, ${money(m.bookValue)}`}, cộng từng dòng được {num(m.qty, 0)} món, {money(m.value)}.
                  </li>
                ))}
                {preview.skipped.map((x, i) => <li key={i}>Bỏ qua “{x.name.slice(0, 90)}”: {x.reason}</li>)}
                {s.flagged > 0 && <li>{s.flagged} dòng có ghi chú cần kiểm lại (bấm “Cần xem lại” bên dưới để lọc).</li>}
              </ul>
            </Card>
          )}

          <Card>
            <CardHeader
              title="Danh sách sẽ nhập"
              action={
                <div className="flex gap-1">
                  {([["all", "Tất cả"], ["status", "Hư hỏng, không dùng"], ["flag", "Cần xem lại"]] as const).map(([k, l]) => (
                    <Button key={k} size="sm" variant={only === k ? "navy" : "ghost"} onClick={() => setOnly(k)}>{l}</Button>
                  ))}
                </div>
              }
            />
            <Table>
              <thead><tr><Th>Tên</Th><Th>Khu vực</Th><Th className="text-right">Số lượng</Th><Th className="text-right">Thành tiền</Th><Th>Ngày dùng</Th><Th>Nơi dùng</Th><Th>Tình trạng</Th><Th>Thao tác</Th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key} className="align-top">
                    <Td>
                      <div>{r.name}</div>
                      {r.flags.map((f) => <div key={f} className="text-xs text-amber-700">{f}</div>)}
                    </Td>
                    <Td className="text-slate-600">{r.section ?? "—"}</Td>
                    <Td className="whitespace-nowrap text-right">{r.quantity} {r.unit}{r.damagedQty > 0 && <div className="text-xs text-red-600">hỏng {r.damagedQty}</div>}</Td>
                    <Td className="text-right">{r.value != null ? money(r.value) : "—"}</Td>
                    <Td>{r.date ? date(r.date + "T00:00:00Z") : r.dateText ?? "—"}</Td>
                    <Td><div>{r.location ?? "—"}</div>{r.usedBy && <div className="text-xs text-slate-500">{r.usedBy}</div>}</Td>
                    <Td><StatusBadge map={TOOL_STATUS} value={r.status} />{r.condition && <div className="mt-1 max-w-56 text-xs text-slate-500">{r.condition}</div>}</Td>
                    <Td>{r.action === "create" ? <Badge color="green">Thêm mới</Badge> : <Badge color="blue">Cập nhật</Badge>}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
        </>
      )}
    </div>
  );
}
