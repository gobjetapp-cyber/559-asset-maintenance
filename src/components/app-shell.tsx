"use client";
import { Logo559 } from "./logo";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  LayoutDashboard, Boxes, CalendarClock, ClipboardCheck, CalendarDays, Wrench, Package, Wallet, BarChart3,
  FolderTree, Users, ScrollText, Settings, Menu, X, LogOut, Bell, QrCode, AlertTriangle, Search, KeyRound, Armchair,
} from "lucide-react";
import { api, useFetch } from "@/lib/client";
import { AuthProvider, type Me } from "./auth-provider";
import { cn, Spinner } from "./ui";
import { NotificationWatcher } from "./notification-watcher";
import { PushBanner } from "./push-setup";
import type { PermissionCode } from "@/lib/permissions";

type NavItem = { href: string; label: string; icon: typeof LayoutDashboard; perm: PermissionCode[]; group?: string };
export const NAV: NavItem[] = [
  { href: "/", label: "Tổng quan", icon: LayoutDashboard, perm: ["dashboard.view"] },
  { href: "/bao-hong", label: "Báo hỏng", icon: AlertTriangle, perm: ["repair.create"] },
  { href: "/quet-qr", label: "Quét mã QR", icon: QrCode, perm: ["asset.view"] },
  { href: "/tai-san", label: "Tài sản – thiết bị", icon: Boxes, perm: ["asset.view"], group: "Quản lý" },
  { href: "/cong-cu", label: "Công cụ dụng cụ", icon: Armchair, perm: ["asset.view"], group: "Quản lý" },
  { href: "/ke-hoach", label: "Kế hoạch bảo trì", icon: CalendarClock, perm: ["plan.view"], group: "Quản lý" },
  { href: "/viec-bao-tri", label: "Việc bảo trì", icon: ClipboardCheck, perm: ["task.view"], group: "Quản lý" },
  { href: "/lich", label: "Lịch bảo trì", icon: CalendarDays, perm: ["plan.view", "task.view"], group: "Quản lý" },
  { href: "/sua-chua", label: "Phiếu sửa chữa", icon: Wrench, perm: ["repair.view"], group: "Quản lý" },
  { href: "/vat-tu", label: "Vật tư – linh kiện", icon: Package, perm: ["part.view"], group: "Quản lý" },
  { href: "/chi-phi", label: "Chi phí – ngân sách", icon: Wallet, perm: ["cost.view"], group: "Quản lý" },
  { href: "/bao-cao", label: "Báo cáo – KPI", icon: BarChart3, perm: ["report.view"], group: "Quản lý" },
  { href: "/danh-muc", label: "Danh mục", icon: FolderTree, perm: ["catalog.manage"], group: "Hệ thống" },
  { href: "/nguoi-dung", label: "Người dùng – phân quyền", icon: Users, perm: ["user.manage", "role.manage"], group: "Hệ thống" },
  { href: "/nhat-ky", label: "Nhật ký thao tác", icon: ScrollText, perm: ["audit.view"], group: "Hệ thống" },
  { href: "/cai-dat", label: "Cài đặt – sao lưu", icon: Settings, perm: ["setting.manage", "backup.manage"], group: "Hệ thống" },
];

export function AppShell({ children }: { children: ReactNode }) {
  const { data, error, reload, setData } = useFetch<{ user: Me; unread: number }>("/api/auth/me");
  const setUnread = useCallback((n: number) => setData((d) => (d && d.unread !== n ? { ...d, unread: n } : d)), [setData]);
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const router = useRouter();

  // Đổi trang thì đóng menu (so với trang trước ngay trong lúc vẽ)
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setOpen(false);
  }
  useEffect(() => {
    if (data?.user.mustChangePassword && pathname !== "/doi-mat-khau") router.replace(`/doi-mat-khau?next=${encodeURIComponent(pathname)}`);
  }, [data, pathname, router]);

  const can = useCallback((...p: PermissionCode[]) => !!data && p.some((x) => data.user.permissions.includes(x)), [data]);

  if (error) return <div className="p-6 text-red-700">Không tải được thông tin đăng nhập: {error}</div>;
  if (!data) return <Spinner />;

  const items = NAV.filter((n) => can(...n.perm));
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));
  const bottom = items.filter((n) => ["/", "/bao-hong", "/quet-qr", "/viec-bao-tri", "/sua-chua", "/tai-san"].includes(n.href)).slice(0, 4);

  async function logout() {
    await api("/api/auth/logout", { method: "POST" }).catch(() => {});
    // Tải lại hẳn trang để xoá dữ liệu cũ trong bộ nhớ
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/login");
  }

  const sidebar = (
    <nav className="flex h-full flex-col bg-navy-900 text-slate-200">
      <div className="px-4 py-4">
        <Logo559 className="h-20 w-full p-1" />
        <div className="mt-2 text-center leading-tight">
          <div className="text-sm font-bold text-white">ASSET &amp; MAINTENANCE</div>
          <div className="text-[11px] text-slate-400">Quản lý tài sản – bảo trì</div>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto px-2 pb-4">
        {items.map((n, i) => {
          const showGroup = n.group && n.group !== items[i - 1]?.group;
          const Icon = n.icon;
          return (
            <div key={n.href}>
              {showGroup && <div className="mt-4 px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">{n.group}</div>}
              <Link
                href={n.href}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium",
                  isActive(n.href) ? "bg-brand-600 text-white" : "text-slate-300 hover:bg-navy-800 hover:text-white",
                )}
              >
                <Icon className="h-[18px] w-[18px] shrink-0" />
                {n.label}
              </Link>
            </div>
          );
        })}
      </div>
      <div className="border-t border-navy-800 p-3">
        <div className="mb-2 px-1 text-sm">
          <div className="font-semibold text-white">{data.user.fullName}</div>
          <div className="text-xs text-slate-400">{data.user.roleName}</div>
        </div>
        <div className="flex gap-1">
          <Link href="/doi-mat-khau" className="flex flex-1 items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs text-slate-300 hover:bg-navy-800">
            <KeyRound className="h-3.5 w-3.5" /> Đổi mật khẩu
          </Link>
          <button onClick={logout} className="flex flex-1 items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs text-slate-300 hover:bg-navy-800">
            <LogOut className="h-3.5 w-3.5" /> Đăng xuất
          </button>
        </div>
      </div>
    </nav>
  );

  return (
    <AuthProvider value={{ me: data.user, unread: data.unread, can, refresh: reload }}>
      <NotificationWatcher onUnread={setUnread} />
      <div className="flex min-h-screen">
        <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-64 lg:block">{sidebar}</aside>
        {open && (
          <div className="no-print fixed inset-0 z-40 lg:hidden">
            <div className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} />
            <div className="absolute inset-y-0 left-0 w-72 shadow-xl">{sidebar}</div>
            <button className="absolute left-72 top-3 ml-2 rounded-full bg-white p-1.5" onClick={() => setOpen(false)} aria-label="Đóng menu">
              <X className="h-5 w-5" />
            </button>
          </div>
        )}
        <div className="flex min-w-0 flex-1 flex-col lg:pl-64 print:pl-0">
          <header className="no-print sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-slate-200 bg-white/95 px-3 backdrop-blur sm:px-4">
            <button className="rounded-lg p-2 hover:bg-slate-100 lg:hidden" onClick={() => setOpen(true)} aria-label="Mở menu">
              <Menu className="h-5 w-5" />
            </button>
            <Link href="/" className="lg:hidden" aria-label="Trang chủ"><Logo559 className="h-9 w-16" /></Link>
            {can("asset.view") && <QuickSearch />}
            <div className="ml-auto flex items-center gap-1">
              <Link href="/thong-bao" className="relative rounded-lg p-2 hover:bg-slate-100" aria-label="Thông báo">
                <Bell className="h-5 w-5 text-slate-600" />
                {data.unread > 0 && (
                  <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                    {data.unread > 99 ? "99+" : data.unread}
                  </span>
                )}
              </Link>
            </div>
          </header>
          <main className="mx-auto w-full max-w-[1400px] flex-1 p-3 pb-24 sm:p-5 lg:pb-6 print:max-w-none print:p-0">
            {pathname !== "/thong-bao" && <PushBanner />}
            {children}
          </main>
        </div>
        {/* Thanh dưới cho điện thoại */}
        <nav className="no-print fixed inset-x-0 bottom-0 z-30 grid border-t border-slate-200 bg-white lg:hidden" style={{ gridTemplateColumns: `repeat(${bottom.length + 1}, 1fr)` }}>
          {bottom.map((n) => {
            const Icon = n.icon;
            return (
              <Link key={n.href} href={n.href} className={cn("flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium", isActive(n.href) ? "text-brand-600" : "text-slate-500")}>
                <Icon className="h-5 w-5" />
                {n.label.split(" – ")[0]}
              </Link>
            );
          })}
          <button onClick={() => setOpen(true)} className="flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium text-slate-500">
            <Menu className="h-5 w-5" /> Thêm
          </button>
        </nav>
      </div>
    </AuthProvider>
  );
}

function QuickSearch() {
  const [q, setQ] = useState("");
  const router = useRouter();
  return (
    <form
      className="relative ml-1 hidden max-w-sm flex-1 sm:block"
      onSubmit={(e) => {
        e.preventDefault();
        if (q.trim()) router.push(`/tai-san?q=${encodeURIComponent(q.trim())}`);
      }}
    >
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Tìm nhanh mã / tên thiết bị…"
        className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm focus:border-brand-500 focus:bg-white focus:outline-none"
      />
    </form>
  );
}
