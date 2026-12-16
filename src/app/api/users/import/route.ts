import { api } from "@/lib/api";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { badRequest } from "@/lib/errors";
import { hashPassword, validatePasswordStrength } from "@/lib/auth";
import { parseStaffWorkbook, STAFF_DEPTS, usernameFor } from "@/lib/staff-import";
import { ROLE_INFO } from "@/lib/permissions";

/**
 * Nhập nhân sự từ file "Báo cáo nhân sự" (Excel).
 * apply=0: xem trước. apply=1: tạo / cập nhật tài khoản, khóa tài khoản người không còn trong danh sách (nếu chọn).
 * Tài khoản không có mã nhân viên (admin…) không bị đụng tới.
 */
export const POST = api(["user.manage"], async ({ req, user }) => {
  const fd = await req.formData();
  const file = fd.get("file");
  if (!(file instanceof File)) throw badRequest("Chọn file Excel danh sách nhân sự");
  if (file.size > 10 * 1024 * 1024) throw badRequest("File quá lớn (tối đa 10 MB)");
  const apply = fd.get("apply") === "1";
  const deactivateMissing = fd.get("deactivateMissing") === "1";
  const password = String(fd.get("password") ?? "");
  let parsed;
  try {
    parsed = await parseStaffWorkbook(Buffer.from(await file.arrayBuffer()));
  } catch (e) {
    throw badRequest((e as Error).message || "Không đọc được file Excel");
  }
  const relevant = parsed.rows.filter((r) => r.role);
  const existing = await prisma.user.findMany({ where: { employeeCode: { not: null } }, include: { role: true } });
  const byCode = new Map(existing.map((u) => [u.employeeCode!, u]));
  const takenNames = new Set((await prisma.user.findMany({ select: { username: true } })).map((u) => u.username));
  const inFile = new Set(relevant.map((r) => r.employeeCode));

  const preview = relevant.map((r) => {
    const u = byCode.get(r.employeeCode);
    const changed = u && (u.fullName !== r.fullName || u.jobTitle !== r.jobTitle || !u.isActive);
    return {
      ...r,
      roleName: ROLE_INFO[r.role!].name,
      username: u?.username ?? usernameFor(r.employeeCode),
      action: !u ? "create" : changed ? "update" : "same",
      currentRole: u ? u.role.name : null,
    };
  });
  const toDeactivate = existing.filter((u) => u.isActive && !inFile.has(u.employeeCode!));
  const summary = {
    sheet: parsed.sheet,
    total: parsed.rows.length,
    relevant: relevant.length,
    create: preview.filter((p) => p.action === "create").length,
    update: preview.filter((p) => p.action === "update").length,
    same: preview.filter((p) => p.action === "same").length,
    deactivate: deactivateMissing ? toDeactivate.length : 0,
    skipped: parsed.rows.length - relevant.length,
  };
  if (!apply) return { summary, rows: preview, deactivate: toDeactivate.map((u) => ({ username: u.username, fullName: u.fullName })) };

  if (summary.create > 0) {
    const err = validatePasswordStrength(password);
    if (err) throw badRequest("Mật khẩu ban đầu: " + err);
  }
  const pwHash = summary.create > 0 ? await hashPassword(password) : "";
  const roles = Object.fromEntries((await prisma.role.findMany()).map((r) => [r.code, r.id]));
  await prisma.$transaction(async (tx) => {
    // Bộ phận: tạo nếu chưa có
    const depts: Record<string, number> = {};
    for (const d of Object.values(STAFF_DEPTS)) {
      depts[d.code] = (await tx.department.upsert({ where: { code: d.code }, update: {}, create: { code: d.code, name: d.name } })).id;
    }
    for (const p of preview) {
      const deptId = p.deptCode ? depts[p.deptCode] ?? null : null;
      if (p.action === "create") {
        let username = p.username;
        for (let i = 2; takenNames.has(username); i++) username = `${p.username}-${i}`;
        takenNames.add(username);
        await tx.user.create({
          data: { username, fullName: p.fullName, employeeCode: p.employeeCode, jobTitle: p.jobTitle, roleId: roles[p.role!], departmentId: deptId, passwordHash: pwHash, mustChangePassword: true },
        });
      } else if (p.action === "update") {
        // Giữ nguyên vai trò đang có (quản trị có thể đã chỉnh tay)
        await tx.user.update({ where: { employeeCode: p.employeeCode }, data: { fullName: p.fullName, jobTitle: p.jobTitle, departmentId: deptId, isActive: true } });
      }
    }
    if (deactivateMissing && toDeactivate.length) {
      const ids = toDeactivate.map((u) => u.id).filter((id) => id !== user.id);
      await tx.user.updateMany({ where: { id: { in: ids } }, data: { isActive: false } });
      await tx.session.deleteMany({ where: { userId: { in: ids } } });
    }
    await audit(user, "USER_IMPORT", "User", null,
      `Nhập nhân sự từ “${file.name}”: thêm ${summary.create}, cập nhật ${summary.update}, khóa ${summary.deactivate}`, null, summary, tx);
  });
  return { ok: true, summary };
});
