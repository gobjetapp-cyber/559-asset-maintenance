import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import RepairList from "./repair-list";

export default function Page() {
  return (
    <Suspense fallback={<Spinner />}>
      <RepairList />
    </Suspense>
  );
}
