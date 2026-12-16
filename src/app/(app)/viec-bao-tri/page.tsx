import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import TaskList from "./task-list";

export default function Page() {
  return (
    <Suspense fallback={<Spinner />}>
      <TaskList />
    </Suspense>
  );
}
