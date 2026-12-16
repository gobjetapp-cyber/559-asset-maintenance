import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import PartsPage from "./parts-page";

export default function Page() {
  return (
    <Suspense fallback={<Spinner />}>
      <PartsPage />
    </Suspense>
  );
}
