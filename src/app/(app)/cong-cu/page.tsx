import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import ToolsPage from "./tools-page";

export default function Page() {
  return (
    <Suspense fallback={<Spinner />}>
      <ToolsPage />
    </Suspense>
  );
}
