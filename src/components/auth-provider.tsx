"use client";
import { createContext, useContext, type ReactNode } from "react";
import type { PermissionCode, RoleCode } from "@/lib/permissions";

export type Me = {
  id: number;
  username: string;
  fullName: string;
  roleCode: RoleCode;
  roleName: string;
  departmentId: number | null;
  permissions: PermissionCode[];
  mustChangePassword: boolean;
};

type Ctx = { me: Me; unread: number; can: (...p: PermissionCode[]) => boolean; refresh: () => void };
const AuthCtx = createContext<Ctx | null>(null);

export function AuthProvider({ value, children }: { value: Ctx; children: ReactNode }) {
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export function useAuth() {
  const c = useContext(AuthCtx);
  if (!c) throw new Error("useAuth phải nằm trong AuthProvider");
  return c;
}
