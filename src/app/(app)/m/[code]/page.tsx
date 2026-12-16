"use client";
// Địa chỉ in trên tem QR: /m/<mã tài sản> → mở hồ sơ máy
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { QrCode } from "lucide-react";
import { api } from "@/lib/client";
import { Button, ErrorBox, Spinner } from "@/components/ui";

function safeDecode(s: string) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export default function ScanRedirectPage() {
  const { code } = useParams<{ code: string }>();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    api<{ id: number }>(`/api/assets/lookup?code=${encodeURIComponent(safeDecode(code))}`)
      .then((a) => alive && router.replace(`/tai-san/${a.id}`))
      .catch((e) => alive && setError((e as Error).message));
    return () => {
      alive = false;
    };
  }, [code, router]);
  if (!error) return <Spinner label="Đang mở hồ sơ máy…" />;
  return (
    <div className="mx-auto max-w-md space-y-3 py-6">
      <ErrorBox message={error} />
      <Link href="/quet-qr"><Button variant="secondary" className="w-full"><QrCode className="h-4 w-4" /> Quét lại</Button></Link>
    </div>
  );
}
