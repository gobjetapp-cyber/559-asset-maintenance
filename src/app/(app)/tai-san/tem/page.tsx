"use client";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Spinner } from "@/components/ui";
import { QrLabels } from "@/components/qr-labels";

function Labels() {
  // Giữ nguyên bộ lọc của danh sách tài sản (nhóm, vị trí, bộ phận, tình trạng…) hoặc ?ids=1,2,3
  const sp = useSearchParams();
  const query = sp.toString() ? `?${sp.toString()}` : "";
  return <QrLabels query={query} backHref={`/tai-san${query}`} backLabel="Về danh sách" />;
}

export default function BulkLabelPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <Labels />
    </Suspense>
  );
}
