import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { ZodError, type ZodType } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { getCurrentUser, assertCan, type CurrentUser } from "./auth";
import { AppError, badRequest } from "./errors";
import type { PermissionCode } from "./permissions";

type Ctx = { params: Promise<Record<string, string>> };
type Handler = (args: { req: NextRequest; user: CurrentUser; params: Record<string, string> }) => Promise<unknown>;

/**
 * Bọc mọi API: kiểm tra đăng nhập, kiểm tra quyền, xử lý lỗi tập trung, trả JSON.
 * perms: cần có ÍT NHẤT MỘT trong các quyền (để trống = chỉ cần đăng nhập).
 */
export function api(perms: PermissionCode[] | null, handler: Handler) {
  return async (req: NextRequest, ctx: Ctx) => {
    try {
      const user = await getCurrentUser();
      if (!user) return NextResponse.json({ error: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại." }, { status: 401 });
      if (perms && perms.length) assertCan(user, ...perms);
      const params = ctx?.params ? await ctx.params : {};
      const result = await handler({ req, user, params });
      if (result instanceof Response) return result;
      return NextResponse.json(result ?? { ok: true });
    } catch (e) {
      return errorResponse(e);
    }
  };
}

export function errorResponse(e: unknown) {
  if (e instanceof AppError) {
    return NextResponse.json({ error: e.message, details: e.details }, { status: e.status });
  }
  if (e instanceof ZodError) {
    const issues = e.issues.map((i) => ({ field: i.path.join("."), message: i.message }));
    return NextResponse.json(
      { error: issues[0]?.message ?? "Dữ liệu nhập chưa hợp lệ", details: issues },
      { status: 400 },
    );
  }
  if (e instanceof Prisma.PrismaClientKnownRequestError) {
    if (e.code === "P2002") {
      const target = String((e.meta as { target?: unknown })?.target ?? "");
      if (target.includes("repair_one_open_per_asset") || target.includes("asset_id"))
        return NextResponse.json({ error: "Máy này đang có phiếu sửa chữa chưa đóng" }, { status: 409 });
      if (target.includes("task_one_open_per_plan") || target.includes("plan_id"))
        return NextResponse.json({ error: "Kế hoạch này đang có việc bảo trì chưa hoàn thành" }, { status: 409 });
      return NextResponse.json({ error: "Mã hoặc tên này đã tồn tại, vui lòng chọn giá trị khác" }, { status: 409 });
    }
    if (e.code === "P2003")
      return NextResponse.json({ error: "Không thể thực hiện vì dữ liệu đang được sử dụng ở nơi khác" }, { status: 409 });
    if (e.code === "P2025") return NextResponse.json({ error: "Không tìm thấy dữ liệu" }, { status: 404 });
  }
  const msg = e instanceof Error ? e.message : String(e);
  if (/check constraint|violates check/i.test(msg)) {
    if (/qty_nonneg|balance_nonneg/.test(msg))
      return NextResponse.json({ error: "Không đủ tồn kho để xuất" }, { status: 400 });
    return NextResponse.json({ error: "Giá trị nhập không hợp lệ" }, { status: 400 });
  }
  if (/repair_one_open_per_asset/.test(msg))
    return NextResponse.json({ error: "Máy này đang có phiếu sửa chữa chưa đóng" }, { status: 409 });
  if (/task_one_open_per_plan/.test(msg))
    return NextResponse.json({ error: "Kế hoạch này đang có việc bảo trì chưa hoàn thành" }, { status: 409 });
  console.error("[API ERROR]", e);
  return NextResponse.json({ error: "Có lỗi hệ thống, vui lòng thử lại sau" }, { status: 500 });
}

export async function parseBody<T>(req: NextRequest, schema: ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw badRequest("Dữ liệu gửi lên không đúng định dạng");
  }
  return schema.parse(raw);
}

export function searchParams(req: NextRequest) {
  return req.nextUrl.searchParams;
}

export function intParam(v: string | null | undefined, fallback?: number) {
  if (v == null || v === "") return fallback;
  const n = Number(v);
  return Number.isInteger(n) ? n : fallback;
}

export function idParam(params: Record<string, string>, key = "id") {
  const n = Number(params[key]);
  if (!Number.isInteger(n) || n <= 0) throw badRequest("Mã không hợp lệ");
  return n;
}

export function pageParams(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const page = Math.max(1, intParam(sp.get("page"), 1)!);
  const pageSize = Math.min(200, Math.max(1, intParam(sp.get("pageSize"), 20)!));
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}
