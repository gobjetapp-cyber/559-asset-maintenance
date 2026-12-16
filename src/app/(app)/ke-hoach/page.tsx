import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import PlanList from "./plan-list";

export default function Page() {
  return (
    <Suspense fallback={<Spinner />}>
      <PlanList />
    </Suspense>
  );
}
