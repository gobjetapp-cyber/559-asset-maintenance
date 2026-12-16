"use client";
import { useAuth } from "@/components/auth-provider";
import { ErrorBox, PageHeader } from "@/components/ui";
import { AssetForm } from "../asset-form";

export default function NewAssetPage() {
  const { can } = useAuth();
  if (!can("asset.create")) return <ErrorBox message="Bạn không có quyền thêm tài sản" />;
  return (
    <div>
      <PageHeader title="Thêm tài sản mới" />
      <AssetForm />
    </div>
  );
}
