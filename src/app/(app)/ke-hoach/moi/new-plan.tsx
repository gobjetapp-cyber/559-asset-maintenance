"use client";
import { useSearchParams } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { PlanForm, emptyPlan } from "../plan-form";

export default function NewPlan() {
  const sp = useSearchParams();
  return (
    <div>
      <PageHeader title="Lập kế hoạch bảo trì" sub="Chọn thiết bị, chu kỳ và danh sách kiểm tra. Hệ thống tự tạo lịch các lần tiếp theo." />
      <PlanForm isNew initial={emptyPlan(sp.get("asset") ?? "")} />
    </div>
  );
}
