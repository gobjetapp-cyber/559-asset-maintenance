"use client";
import { useParams } from "next/navigation";
import { useFetch } from "@/lib/client";
import { useAuth } from "@/components/auth-provider";
import { ErrorBox, PageHeader, Spinner } from "@/components/ui";
import { AssetForm, assetToForm } from "../../asset-form";

export default function EditAssetPage() {
  const { id } = useParams<{ id: string }>();
  const { can } = useAuth();
  const { data, error } = useFetch<{ asset: Record<string, unknown> }>(`/api/assets/${id}`);
  if (!can("asset.edit")) return <ErrorBox message="Bạn không có quyền sửa tài sản" />;
  if (error) return <ErrorBox message={error} />;
  if (!data) return <Spinner />;
  return (
    <div>
      <PageHeader title={`Sửa tài sản ${String(data.asset.code)}`} />
      <AssetForm id={Number(id)} initial={assetToForm(data.asset)} />
    </div>
  );
}
