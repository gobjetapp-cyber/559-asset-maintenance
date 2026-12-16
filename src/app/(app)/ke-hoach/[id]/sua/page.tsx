"use client";
import { use } from "react";
import { useFetch } from "@/lib/client";
import { ErrorBox, PageHeader, Spinner } from "@/components/ui";
import { toDateInput } from "@/lib/format";
import { PlanForm, type PlanFormValue } from "../../plan-form";
import type { FrequencyKey } from "@/lib/labels";

type P = {
  id: number; code: string; assetId: number; title: string; description: string | null; frequencyType: FrequencyKey; intervalValue: number; startDate: string;
  nextDueDate: string | null; lastDoneMeter: string | null; remindDaysBefore: number; assigneeId: number | null; estimatedMinutes: number | null;
  materialsNote: string | null; estimatedCost: string | null; note: string | null; checklist: { content: string; standard: string | null; isRequired: boolean }[];
};
const s = (x: unknown) => (x == null ? "" : String(x));

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data, error } = useFetch<{ plan: P }>(`/api/plans/${id}`);
  if (error) return <ErrorBox message={error} />;
  if (!data) return <Spinner />;
  const p = data.plan;
  const init: PlanFormValue = {
    assetId: s(p.assetId), title: p.title, description: s(p.description), frequencyType: p.frequencyType, intervalValue: s(p.intervalValue),
    startDate: toDateInput(p.startDate), nextDueDate: toDateInput(p.nextDueDate), lastDoneMeter: s(p.lastDoneMeter), remindDaysBefore: s(p.remindDaysBefore),
    assigneeId: s(p.assigneeId), estimatedMinutes: s(p.estimatedMinutes), materialsNote: s(p.materialsNote), estimatedCost: s(p.estimatedCost), note: s(p.note),
    checklist: p.checklist.map((c) => ({ content: c.content, standard: c.standard ?? "", isRequired: c.isRequired })),
  };
  return (
    <div>
      <PageHeader title={`Sửa kế hoạch ${p.code}`} sub="Thay đổi áp dụng cho các lần bảo trì chưa bắt đầu" />
      <PlanForm planId={p.id} isNew={false} initial={init} />
    </div>
  );
}
