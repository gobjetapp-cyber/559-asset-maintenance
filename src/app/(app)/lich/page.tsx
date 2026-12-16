"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { qs, useFetch } from "@/lib/client";
import { useOptions } from "@/components/shared";
import { Button, Card, Empty, ErrorBox, PageHeader, Select, Spinner, Tabs, cn } from "@/components/ui";

type Ev = { id: string; taskId: number; date: string; title: string; assetCode: string; assetName: string; assignee: string | null; status: string; overdue: boolean; projected: boolean };
type Mode = "month" | "week" | "day";
const WD = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

// Ngày dạng "YYYY-MM-DD" (UTC) để khớp cột DATE trong cơ sở dữ liệu
const key = (d: Date) => d.toISOString().slice(0, 10);
const add = (d: Date, n: number) => new Date(d.getTime() + n * 86400000);
const todayKey = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Ho_Chi_Minh" });
const parse = (k: string) => new Date(k + "T00:00:00Z");
const mondayOf = (d: Date) => add(d, -((d.getUTCDay() + 6) % 7));
const fmt = (d: Date) => `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`;

function color(e: Ev) {
  if (e.projected) return "border-dashed border-slate-300 bg-white text-slate-500";
  if (e.status === "COMPLETED") return "border-emerald-200 bg-emerald-50 text-emerald-800";
  if (e.status === "SKIPPED") return "border-slate-200 bg-slate-50 text-slate-400 line-through";
  if (e.overdue) return "border-red-200 bg-red-50 text-red-800";
  if (e.status === "IN_PROGRESS") return "border-amber-200 bg-amber-50 text-amber-800";
  return "border-blue-200 bg-blue-50 text-blue-800";
}

function Chip({ e, full }: { e: Ev; full?: boolean }) {
  const body = (
    <div className={cn("truncate rounded border px-1.5 py-0.5 text-xs", color(e))} title={`${e.assetCode} – ${e.title}${e.assignee ? " · " + e.assignee : ""}${e.projected ? " (dự kiến)" : ""}`}>
      <b>{e.assetCode}</b> {full ? `${e.assetName} – ${e.title}` : e.title}
      {full && e.assignee && <span className="ml-1 opacity-70">· {e.assignee}</span>}
    </div>
  );
  return e.projected ? body : <Link href={`/viec-bao-tri/${e.taskId}`}>{body}</Link>;
}

export default function Page() {
  const [mode, setMode] = useState<Mode>("month");
  const [anchor, setAnchor] = useState(todayKey());
  const [assetId, setAssetId] = useState("");
  const opts = useOptions("assets");
  const a = parse(anchor);

  const range = useMemo(() => {
    if (mode === "day") return { from: a, to: a };
    if (mode === "week") { const m = mondayOf(a); return { from: m, to: add(m, 6) }; }
    const first = new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), 1));
    const start = mondayOf(first);
    return { from: start, to: add(start, 41) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, anchor]);
  const { data, error, loading, reload } = useFetch<{ today: string; events: Ev[] }>(`/api/calendar${qs({ from: key(range.from), to: key(range.to), assetId })}`);
  const byDay = useMemo(() => {
    const m = new Map<string, Ev[]>();
    for (const e of data?.events ?? []) { const k = e.date.slice(0, 10); m.set(k, [...(m.get(k) ?? []), e]); }
    return m;
  }, [data]);

  function move(dir: number) {
    if (mode === "day") setAnchor(key(add(a, dir)));
    else if (mode === "week") setAnchor(key(add(a, 7 * dir)));
    else setAnchor(key(new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth() + dir, 1))));
  }
  const title = mode === "month" ? `Tháng ${a.getUTCMonth() + 1}/${a.getUTCFullYear()}` : mode === "week" ? `Tuần ${fmt(range.from)} – ${fmt(range.to)}/${range.to.getUTCFullYear()}` : `${WD[(a.getUTCDay() + 6) % 7]}, ${fmt(a)}/${a.getUTCFullYear()}`;
  const tk = todayKey();

  return (
    <div>
      <PageHeader title="Lịch bảo trì" sub="Việc đã lên lịch và các lần dự kiến tiếp theo (khung nét đứt)" />
      <Tabs tabs={[{ key: "month", label: "Tháng" }, { key: "week", label: "Tuần" }, { key: "day", label: "Ngày" }]} value={mode} onChange={setMode} />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="icon" aria-label="Trước" onClick={() => move(-1)}><ChevronLeft className="h-4 w-4" /></Button>
        <Button variant="secondary" onClick={() => setAnchor(tk)}>Hôm nay</Button>
        <Button variant="secondary" size="icon" aria-label="Sau" onClick={() => move(1)}><ChevronRight className="h-4 w-4" /></Button>
        <h2 className="mx-2 text-lg font-semibold text-navy-900">{title}</h2>
        <Select className="ml-auto w-full sm:w-64" value={assetId} onChange={(e) => setAssetId(e.target.value)}>
          <option value="">Tất cả thiết bị</option>
          {opts.assets?.map((x) => <option key={x.id} value={x.id}>{x.code} – {x.name}</option>)}
        </Select>
      </div>
      <div className="mb-3 flex flex-wrap gap-3 text-xs text-slate-600">
        {[["bg-blue-100", "Chờ làm"], ["bg-amber-100", "Đang làm"], ["bg-red-100", "Quá hạn"], ["bg-emerald-100", "Đã xong"], ["border border-dashed border-slate-400", "Dự kiến"]].map(([c, l]) => (
          <span key={l} className="inline-flex items-center gap-1"><span className={cn("inline-block h-3 w-3 rounded", c)} />{l}</span>
        ))}
      </div>
      {error ? <ErrorBox message={error} onRetry={reload} /> : loading && !data ? <Spinner /> : mode === "day" ? (
        <Card className="p-3">
          {(byDay.get(anchor) ?? []).length === 0 ? <Empty text="Không có việc bảo trì trong ngày" /> : (
            <div className="space-y-2">{byDay.get(anchor)!.map((e) => <Chip key={e.id} e={e} full />)}</div>
          )}
        </Card>
      ) : mode === "week" ? (
        <div className="grid gap-2 md:grid-cols-7">
          {Array.from({ length: 7 }, (_, i) => add(range.from, i)).map((d) => {
            const k = key(d);
            const evs = byDay.get(k) ?? [];
            return (
              <Card key={k} className={cn("min-h-32 p-2", k === tk && "ring-2 ring-brand-500")}>
                <button className="mb-1 text-sm font-semibold text-navy-900 hover:underline" onClick={() => { setAnchor(k); setMode("day"); }}>{WD[i(d)]} {fmt(d)}</button>
                <div className="space-y-1">{evs.length ? evs.map((e) => <Chip key={e.id} e={e} full />) : <p className="text-xs text-slate-300">—</p>}</div>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card className="overflow-x-auto">
          <div className="grid min-w-[720px] grid-cols-7 border-b border-slate-200 bg-slate-50 text-center text-xs font-semibold text-slate-600">
            {WD.map((w) => <div key={w} className="py-2">{w}</div>)}
          </div>
          <div className="grid min-w-[720px] grid-cols-7">
            {Array.from({ length: 42 }, (_, n) => add(range.from, n)).map((d) => {
              const k = key(d);
              const evs = byDay.get(k) ?? [];
              const inMonth = d.getUTCMonth() === a.getUTCMonth();
              return (
                <div key={k} className={cn("min-h-24 border-b border-r border-slate-100 p-1", !inMonth && "bg-slate-50/60")}>
                  <button onClick={() => { setAnchor(k); setMode("day"); }}
                    className={cn("mb-0.5 flex h-6 w-6 items-center justify-center rounded-full text-xs", k === tk ? "bg-brand-600 font-bold text-white" : inMonth ? "text-slate-700 hover:bg-slate-100" : "text-slate-300")}>
                    {d.getUTCDate()}
                  </button>
                  <div className="space-y-0.5">
                    {evs.slice(0, 3).map((e) => <Chip key={e.id} e={e} />)}
                    {evs.length > 3 && <button className="text-xs text-brand-700 hover:underline" onClick={() => { setAnchor(k); setMode("day"); }}>+{evs.length - 3} việc nữa</button>}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}
    </div>
  );
}

function i(d: Date) {
  return (d.getUTCDay() + 6) % 7;
}
