"use client";
import { Logo559 } from "@/components/logo";
import { useState } from "react";
import { LogIn } from "lucide-react";
import { api } from "@/lib/client";
import { Button, Field, Input } from "@/components/ui";

export default function LoginPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const r = await api<{ mustChangePassword: boolean }>("/api/auth/login", { method: "POST", json: { username, password } });
      const next = new URLSearchParams(window.location.search).get("next");
      const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
      window.location.href = r.mustChangePassword ? `/doi-mat-khau?next=${encodeURIComponent(safeNext)}` : safeNext;
    } catch (err) {
      setError((err as Error).message);
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-navy-950 via-navy-900 to-brand-700 p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center text-white">
          <Logo559 className="mx-auto mb-4 h-36 w-52 rounded-2xl p-2 shadow-lg" />
          <h1 className="text-2xl font-extrabold tracking-tight">559 ASSET &amp; MAINTENANCE</h1>
          <p className="text-sm text-blue-100">Quản lý tài sản – bảo trì thiết bị Xưởng giặt 559</p>
        </div>
        <form onSubmit={submit} className="space-y-4 rounded-2xl bg-white p-6 shadow-xl">
          <Field label="Tên đăng nhập">
            <Input autoFocus autoComplete="username" autoCapitalize="none" value={username} onChange={(e) => setUsername(e.target.value)} required />
          </Field>
          <Field label="Mật khẩu">
            <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </Field>
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <Button type="submit" size="lg" className="w-full justify-center" loading={loading}>
            <LogIn className="h-5 w-5" /> Đăng nhập
          </Button>
          <p className="text-center text-xs text-slate-500">Quên mật khẩu? Liên hệ quản trị viên để đặt lại.</p>
        </form>
      </div>
    </main>
  );
}
