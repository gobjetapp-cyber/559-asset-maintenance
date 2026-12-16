// Nhập danh mục TSCĐ và công cụ dụng cụ (CCDC) từ file Excel kiểm kê của xưởng, chạy từ cửa sổ lệnh.
// Cùng cách đọc và cùng cách ghi với trang "Tài sản – thiết bị › Nhập TSCĐ" và "Công cụ dụng cụ › Nhập".
// Chạy: npx tsx --conditions=react-server scripts/nhap-danh-muc.ts "<file.xlsx>"        → chỉ xem trước, không ghi
//       npx tsx --conditions=react-server scripts/nhap-danh-muc.ts "<file.xlsx>" ghi    → ghi vào phần mềm
// Người thực hiện ghi trong nhật ký là tài khoản admin. Nhập lại lần nữa chỉ cập nhật, không tạo trùng.
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";

const vnd = (n: number) => Math.round(n).toLocaleString("vi-VN");

async function main() {
  const [file, mode] = process.argv.slice(2);
  if (!file) throw new Error('Thiếu đường dẫn file Excel. Ví dụ: scripts/nhap-danh-muc.ts "D:\\DANH MUC TSCD.xlsx" ghi');
  const ghi = mode === "ghi";
  const buf = fs.readFileSync(path.resolve(file));
  const name = path.basename(file);

  const { workbookToGrids, textToGrids, parseFixedAssetGrids } = await import("../src/lib/fixed-asset-import");
  const { parseToolGrids } = await import("../src/lib/tool-import");
  const { previewFixedAssets, applyFixedAssets } = await import("../src/lib/fixed-asset-apply");
  const { previewTools, applyTools } = await import("../src/lib/tool-apply");
  const { prisma } = await import("../src/lib/db");

  // Cho phép file .txt xuất từ Excel (dùng khi thử), còn lại đọc như .xlsx
  const grids = /\.txt$/i.test(name) ? textToGrids(buf.toString("utf8")) : await workbookToGrids(buf);

  const fa = parseFixedAssetGrids(grids);
  const faRows = await previewFixedAssets(fa);
  const byGroup: Record<string, number> = {};
  for (const r of faRows) byGroup[r.groupName] = (byGroup[r.groupName] ?? 0) + 1;
  console.log(`TSCĐ (sheet ${fa.master}): ${faRows.length} tài sản — thêm mới ${faRows.filter((r) => r.action === "create").length}, cập nhật ${faRows.filter((r) => r.action === "update").length}`);
  for (const [g, n] of Object.entries(byGroup)) console.log(`  • ${g}: ${n}`);
  console.log(`  Không hoạt động bình thường: ${faRows.filter((r) => r.status !== "ACTIVE").length}; cần xem lại: ${faRows.filter((r) => r.flags.length).length}`);
  for (const s of fa.skipped) console.log(`  Bỏ qua: ${s.name.slice(0, 70)} (${s.reason})`);
  for (const c of fa.compared) {
    if (c.missingHere.length) console.log(`  Có trong sổ TSCĐ nhưng không có ở sheet ${c.sheet}: ${c.missingHere.join(", ")}`);
    if (c.onlyHere.length) console.log(`  Chỉ có ở sheet ${c.sheet}: ${c.onlyHere.join(", ")}`);
  }

  const tp = parseToolGrids(grids);
  const tRows = await previewTools(tp);
  console.log(`CCDC (${tp.sheets.join(", ")}): ${tRows.length} dòng, ${tRows.reduce((a, r) => a + r.quantity, 0)} cái, ${vnd(tRows.reduce((a, r) => a + (r.value ?? 0), 0))} đ — thêm mới ${tRows.filter((r) => r.action === "create").length}, cập nhật ${tRows.filter((r) => r.action === "update").length}`);
  console.log(`  Hỏng: ${tRows.filter((r) => r.status === "DAMAGED").length}; đã thanh lý: ${tRows.filter((r) => r.status === "DISPOSED").length}; không dùng: ${tRows.filter((r) => r.status === "UNUSED").length}; khớp danh sách hư hỏng: ${tp.matched}/${tp.damagedListed}`);

  if (!ghi) {
    console.log('\nChưa ghi gì. Thêm chữ "ghi" ở cuối lệnh để ghi vào phần mềm.');
    return;
  }
  const admin = await prisma.user.findFirst({ where: { username: "admin" }, include: { role: true } });
  if (!admin) throw new Error("Không thấy tài khoản admin");
  const actor = { id: admin.id, username: admin.username, fullName: admin.fullName, roleCode: admin.role.code, roleName: admin.role.name, departmentId: admin.departmentId, permissions: [], mustChangePassword: false } as never;
  const a = await applyFixedAssets(fa, actor, name);
  console.log(`Đã ghi TSCĐ: thêm ${a.created}, cập nhật ${a.updated}.`);
  const t = await applyTools(tp, actor, name);
  console.log(`Đã ghi CCDC: thêm ${t.created}, cập nhật ${t.updated}.`);
}
main().then(
  () => process.exit(0),
  (e) => {
    console.error("Lỗi:", e instanceof Error ? e.message : e);
    process.exit(1);
  },
);
