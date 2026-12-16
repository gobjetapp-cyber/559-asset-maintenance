import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import AuditPage from "./audit-page";

export default function Page() {
  return (
    <Suspense fallback={<Spinner />}>
      <AuditPage />
    </Suspense>
  );
}
