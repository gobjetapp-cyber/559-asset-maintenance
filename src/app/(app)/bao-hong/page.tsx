import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import ReportForm from "./report-form";

export default function Page() {
  return (
    <Suspense fallback={<Spinner />}>
      <ReportForm />
    </Suspense>
  );
}
