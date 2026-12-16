import "server-only";
import { headers } from "next/headers";
import { prisma, type Tx } from "./db";
import type { CurrentUser } from "./auth";

// Chuyển Decimal/Date thành dạng lưu được trong JSON
function plain(v: unknown): unknown {
  if (v == null) return v;
  return JSON.parse(JSON.stringify(v, (_k, val) => (typeof val === "bigint" ? val.toString() : val)));
}

export async function audit(
  user: CurrentUser | null,
  action: string,
  entityType: string,
  entityId: string | number | null,
  description?: string,
  oldData?: unknown,
  newData?: unknown,
  tx?: Tx,
) {
  let ip: string | null = null;
  try {
    const h = await headers();
    ip = (h.get("x-forwarded-for")?.split(",")[0] ?? "").trim() || null;
  } catch {
    // ngoài request (ví dụ script) – bỏ qua
  }
  const client = tx ?? prisma;
  await client.auditLog.create({
    data: {
      userId: user?.id ?? null,
      action,
      entityType,
      entityId: entityId == null ? null : String(entityId),
      description,
      oldData: plain(oldData) as never,
      newData: plain(newData) as never,
      ip,
    },
  });
}
