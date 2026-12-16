"use client";
import { useState } from "react";
import { KeyRound } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/client";
import { useAuth } from "@/components/auth-provider";
import { Button, Card, Field, Input, PageHeader } from "@/components/ui";

export default function ChangePasswordPage() {
  const { me } = useAuth();
  const [cur, setCur] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="mx-auto max-w-md">
      <PageHeader title="Đổi mật khẩu" sub={me.mustChangePassword ? "Bạn cần đổi mật khẩu ban đầu trước khi sử dụng." : undefined} />
      <Card className="p-5">
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (pw !== pw2) return toast.error("Hai lần nhập mật khẩu mới không khớp");
            setBusy(true);
            try {
              await api("/api/auth/change-password", { method: "POST", json: { currentPassword: cur, newPassword: pw } });
              toast.success("Đã đổi mật khẩu");
              const next = new URLSearchParams(window.location.search).get("next");
              window.location.href = next && next.startsWith("/") && !next.startsWith("//") && next !== "/doi-mat-khau" ? next : "/";
            } catch (err) {
              toast.error((err as Error).message);
              setBusy(false);
            }
          }}
        >
          <Field label="Mật khẩu hiện tại" required><Input type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} required /></Field>
          <Field label="Mật khẩu mới" required hint="Ít nhất 8 ký tự, có cả chữ và số"><Input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} required /></Field>
          <Field label="Nhập lại mật khẩu mới" required><Input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} required /></Field>
          <Button type="submit" className="w-full justify-center" size="lg" loading={busy}><KeyRound className="h-4 w-4" /> Đổi mật khẩu</Button>
        </form>
      </Card>
    </div>
  );
}
