import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import NewPlan from "./new-plan";

export default function Page() {
  return (
    <Suspense fallback={<Spinner />}>
      <NewPlan />
    </Suspense>
  );
}
