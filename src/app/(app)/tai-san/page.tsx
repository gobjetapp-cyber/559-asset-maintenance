import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import AssetList from "./asset-list";

export default function Page() {
  return (
    <Suspense fallback={<Spinner />}>
      <AssetList />
    </Suspense>
  );
}
