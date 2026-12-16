"use client";
import { useParams } from "next/navigation";
import { QrLabels } from "@/components/qr-labels";

export default function AssetLabelPage() {
  const { id } = useParams<{ id: string }>();
  return <QrLabels query={`?ids=${encodeURIComponent(id)}`} backHref={`/tai-san/${id}`} backLabel="Về hồ sơ máy" />;
}
