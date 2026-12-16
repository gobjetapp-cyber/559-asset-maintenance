"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, ArrowLeft, FileSpreadsheet, Upload } from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { Badge, Button, Card, CardHeader, ErrorBox, PageHeader, StatCard, StatusBadge, Table, Td, Th } from "@/components/ui";
import { api } from "@/lib/client";
import { ASSET_STATUS } from "@/lib/labels";
import { date, money } from "@/lib/format";

type Row = {
  code: string; name: string; groupName: string; categoryName: string; serial: string | null; date: string | null; amount: number | null;
  deptText: string | null; locationName: string | null; condition: string | null; status: string; flags: string[]; action: "create" | "update"; currentStatus: string | null;
};
type Preview = {
  master: string;
  compared: { sheet: string; onlyHere: string[]; missingHere: string[] }[];
  skipped: { sheet: string; name: string; reason: string }[];
  duplicates: string[];
  byGroup: Record<string, number>;
  summary: { total: number; create: number; update: number; notActive: number; flagged: number };
  rows: Row[];
};

export default function ImportFixedAssetsPage() {
  const { can } = useAuth();
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [only, setOnly] = useState<"all" | "flag" | "status">("all");

  if (!can("asset.create")) return <ErrorBox message="Bạn không có quyền thêm tài sản" />;

  const send = async (apply: boolean) => {
    if (!file) return;
    const fd = new FormData();
    fd.set("file", file);
    fd.set("apply", apply ? "1" : "0");
    setBusy(true);
    setError(null);
    try {
      if (apply) {
        const r = await api<{ created: number; updated: number }>("/api/assets/import", { method: "POST", body: fd });
        toast.success(`Đã nhập: thêm ${r.created} tài sản, cập nhật ${r.updated} tài sản`);
        router.push("/tai-san");
      } else {
        setPreview(await api<Preview>("/api/assets/import", { method: "POST", body: fd }));
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const rows = preview?.rows.filter((r) => (only === "flag" ? r.flags.length > 0 : only === "status" ? r.status !== "ACTIVE" : true)) ?? [];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Nhập danh mục tài sản cố định"
        sub="Đọc file Excel danh mục TSCĐ của xưởng, xem trước rồi mới nhập. Máy đã có (trùng mã) chỉ được cập nhật số liệu theo sổ, giữ nguyên tình trạng và lịch sử."
        actions={
          <Link href="/tai-san">
            <Button variant="secondary"><ArrowLeft className="h-4 w-4" /> Về danh sách tài sản</Button>
          </Link>
        }
      />

      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-300 px-4 py-3 text-sm hover:bg-slate-50">
            <FileSpreadsheet className="h-5 w-5 text-emerald-600" />
            <span>{file ? file.name : "Chọn file Excel (.xlsx)"}</span>
            <input
              type="file"
              accept=".xlsx"
              className="hidden"
              onChange={(e) => {
                setFile(e.target.files?.[0] ?? null);
                setPreview(null);
                setError(null);
              }}
            />
          </label>
          <Button onClick={() => send(false)} disabled={!file} loading={busy && !preview}>
            Xem trước
          </Button>
          {preview && (
            <Button variant="success" onClick={() => send(true)} loading={busy}>
              <Upload className="h-4 w-4" /> Nhập {preview.summary.total} tài sản
            </Button>
          )}
        </div>
        <p className="mt-2 text-xs text-slate-500">
          File cần có bảng với các cột Mã TSCĐ, Tên TSCĐ (thêm Seri, Ngày, Thành tiền, Bộ phận, Vị trí, Ghi chú, Tình trạng nếu có). Sheet có cột Thành tiền và nhiều dòng nhất được dùng làm danh sách chính.
        </p>
        {error && <div className="mt-3"><ErrorBox message={error} /></div>}
      </Card>

      {preview && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatCard label="Tổng số tài sản" value={preview.summary.total} />
            <StatCard label="Thêm mới" value={preview.summary.create} />
            <StatCard label="Cập nhật (đã có mã)" value={preview.summary.update} />
            <StatCard label="Không hoạt động bình thường" value={preview.summary.notActive} />
          </div>

          <Card>
            <CardHeader title="Theo nhóm TSCĐ" sub={`Danh sách chính: sheet “${preview.master}”`} />
            <div className="flex flex-wrap gap-2 p-4">
              {Object.entries(preview.byGroup).map(([g, c]) => (
                <Badge key={g} color="blue">{g}: {c}</Badge>
              ))}
            </div>
          </Card>

          {(preview.compared.some((c) => c.onlyHere.length || c.missingHere.length) || preview.skipped.length > 0 || preview.duplicates.length > 0) && (
            <Card className="border-amber-200 bg-amber-50/50">
              <CardHeader title={<span className="inline-flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-amber-600" /> Cần anh xem lại</span>} />
              <ul className="list-disc space-y-1 px-8 py-3 text-sm text-slate-700">
                {preview.compared.map((c) => (
                  <li key={c.sheet}>
                    So với sheet “{c.sheet}”:
                    {c.onlyHere.length > 0 && <> có thêm {c.onlyHere.join(", ")} (chưa có ngày và nguyên giá);</>}
                    {c.missingHere.length > 0 && <> thiếu {c.missingHere.join(", ")}.</>}
                    {!c.onlyHere.length && !c.missingHere.length && " khớp nhau."}
                  </li>
                ))}
                {preview.skipped.map((s, i) => (
                  <li key={i}>Bỏ qua dòng “{s.name.length > 90 ? s.name.slice(0, 90) + "…" : s.name}”: {s.reason}</li>
                ))}
                {preview.duplicates.length > 0 && <li>Mã bị trùng trong file (chỉ lấy dòng đầu): {preview.duplicates.join(", ")}</li>}
              </ul>
            </Card>
          )}

          <Card>
            <CardHeader
              title="Danh sách sẽ nhập"
              action={
                <div className="flex gap-1">
                  {([["all", "Tất cả"], ["status", "Không bình thường"], ["flag", "Cần xem lại"]] as const).map(([k, l]) => (
                    <Button key={k} size="sm" variant={only === k ? "navy" : "ghost"} onClick={() => setOnly(k)}>{l}</Button>
                  ))}
                </div>
              }
            />
            <Table>
              <thead>
                <tr>
                  <Th>Mã</Th>
                  <Th>Tên tài sản</Th>
                  <Th>Nhóm thiết bị</Th>
                  <Th>Ngày đưa vào dùng</Th>
                  <Th className="text-right">Nguyên giá</Th>
                  <Th>Vị trí</Th>
                  <Th>Tình trạng</Th>
                  <Th>Thao tác</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.code} className="align-top">
                    <Td className="font-medium">{r.code}</Td>
                    <Td>
                      <div>{r.name}</div>
                      {r.serial && <div className="text-xs text-slate-500">Seri: {r.serial}</div>}
                      {r.flags.map((f) => <div key={f} className="text-xs text-amber-700">{f}</div>)}
                    </Td>
                    <Td>
                      <div>{r.categoryName}</div>
                      <div className="text-xs text-slate-500">{r.groupName}</div>
                    </Td>
                    <Td>{r.date ? date(r.date + "T00:00:00Z") : "—"}</Td>
                    <Td className="text-right">{r.amount ? money(r.amount) : "—"}</Td>
                    <Td>
                      <div>{r.locationName ?? "—"}</div>
                      {r.deptText && <div className="text-xs text-slate-500">{r.deptText}</div>}
                    </Td>
                    <Td>
                      <StatusBadge map={ASSET_STATUS} value={r.status} />
                      {r.condition && r.status !== "ACTIVE" && <div className="mt-1 max-w-56 text-xs text-slate-500">{r.condition}</div>}
                    </Td>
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
