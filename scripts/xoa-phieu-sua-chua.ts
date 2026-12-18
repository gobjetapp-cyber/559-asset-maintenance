// Xóa hẳn phiếu sửa chữa nhập nhầm / phiếu thử. CHỈ ADMIN (người quản trị phần mềm) dùng.
// Chạy: npx tsx --conditions=react-server scripts/xoa-phieu-sua-chua.ts SC-2612-0001 SC-2612-0002       → chỉ liệt kê, không xóa
//       npx tsx --conditions=react-server scripts/xoa-phieu-sua-chua.ts SC-2612-0001 SC-2612-0002 xoa   → tự sao lưu rồi xóa
//
// Với mỗi phiếu: xóa phiếu, kết quả sửa (repair_records), lịch sử phiếu (repair_status_history), chi phí (maintenance_costs),
// ảnh/file đính kèm (cả file trên ổ đĩa), thông báo trỏ tới phiếu, lịch sử tình trạng máy do phiếu ghi.
// Vật tư đã xuất cho phiếu (maintenance_materials) được trả lại kho, ghi phiếu nhập trả lại; phiếu xuất/nhập kho cũ giữ lại trong lịch sử kho.
// Không xóa nhật ký hệ thống (audit_logs) cũ; ghi thêm dòng nhật ký "REPAIR_DELETE" cho mỗi phiếu.
// Có 1 mã không tìm thấy thì dừng, không xóa phiếu nào.
import "dotenv/config";
import type { RepairDeletePreview, RepairDeleteResult } from "../src/lib/repair-delete";

async function main() {
  const args = process.argv.slice(2);
  const xoa = args.includes("xoa");
  const codes = [...new Set(args.filter((a) => a !== "xoa").map((a) => a.trim().toUpperCase()).filter(Boolean))];
  if (!codes.length) throw new Error("Chưa nhập mã phiếu. Ví dụ: scripts/xoa-phieu-sua-chua.ts SC-2612-0001 SC-2612-0002");

  const { prisma } = await import("../src/lib/db");
  const { previewRepairDeletion, deleteRepairRequest, deleteRepairFiles, DELETE_TX_OPTIONS } = await import("../src/lib/repair-delete");
  const { REPAIR_STATUS } = await import("../src/lib/labels");

  const previews: RepairDeletePreview[] = [];
  const missing: string[] = [];
  for (const code of codes) {
    try {
      previews.push(await previewRepairDeletion(prisma, { code }));
    } catch {
      missing.push(code);
    }
  }
  if (missing.length) throw new Error(`Không tìm thấy phiếu: ${missing.join(", ")}. Em dừng, chưa xóa gì.`);

  const vnd = (n: number) => `${n.toLocaleString("vi-VN")} đ`;
  const when = (d: Date) => d.toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
  console.log(`Phiếu sửa chữa sẽ xóa (${previews.length}):`);
  for (const p of previews) {
    const c = p.counts;
    console.log(`\n■ ${p.code} – máy ${p.asset.code} ${p.asset.name} – ${REPAIR_STATUS[p.status as keyof typeof REPAIR_STATUS]?.label ?? p.status} – tạo lúc ${when(p.createdAt)}`);
    console.log(`  Mô tả: ${p.description.slice(0, 120)}`);
    console.log(`  • Kết quả sửa (repair_records): ${c.record}`);
    console.log(`  • Lịch sử phiếu (repair_status_history): ${c.statusHistory}`);
    console.log(`  • Chi phí (maintenance_costs): ${c.costs} dòng, ${vnd(c.costAmount)}`);
    console.log(`  • Vật tư đã dùng (maintenance_materials): ${c.materials}${p.materials.length ? " → trả lại kho: " + p.materials.map((m) => `${m.code} ${m.name} ${m.quantity} ${m.unit}`).join("; ") : ""}`);
    console.log(`  • Phiếu nhập/xuất kho gắn phiếu (inventory_transactions): ${c.inventoryTxns} → giữ trong lịch sử kho, chỉ bỏ liên kết`);
    console.log(`  • Lần lắp linh kiện (part_installations): ${c.partInstallations}`);
    console.log(`  • Ảnh/file đính kèm (attachments): ${c.attachments}${p.attachments.length ? " – " + p.attachments.map((a) => a.fileName).join(", ") : ""}`);
    console.log(`  • Thông báo (notifications): ${c.notifications}`);
    console.log(`  • Lịch sử tình trạng máy do phiếu ghi (asset_status_history): ${c.assetStatusHistory}`);
    console.log(`  • Nhật ký hệ thống cũ (audit_logs): ${c.auditLogsKept} → GIỮ NGUYÊN`);
  }
  console.log(`\nSau khi xóa: chi phí, KPI (MTBF/MTTR, thời gian dừng máy) và lịch sử thiết bị tự tính lại, không còn tính các phiếu này.`);

  if (!xoa) {
    console.log('\nChưa xóa gì. Thêm chữ "xoa" ở cuối lệnh để xóa.');
    return;
  }

  // Người thực hiện ghi vào nhật ký: tài khoản Admin đang hoạt động (ưu tiên "admin")
  const admin =
    (await prisma.user.findFirst({ where: { username: "admin", isActive: true, role: { code: "ADMIN" } }, include: { role: true } })) ??
    (await prisma.user.findFirst({ where: { isActive: true, role: { code: "ADMIN" } }, include: { role: true }, orderBy: { id: "asc" } }));
  if (!admin) throw new Error("Không tìm thấy tài khoản Admin nào đang hoạt động để ghi nhật ký. Em dừng, chưa xóa gì.");
  const user = {
    id: admin.id, username: admin.username, fullName: admin.fullName, roleCode: "ADMIN" as const, roleName: admin.role.name,
    departmentId: admin.departmentId, permissions: [], mustChangePassword: false,
  };

  console.log("\nĐang sao lưu trước khi xóa...");
  const { runBackup } = await import("../src/lib/backup");
  const b = await runBackup();
  console.log(`Đã sao lưu ${b.file} (${b.rows} dòng).`);

  const results = await prisma.$transaction(async (tx) => {
    const out: RepairDeleteResult[] = [];
    for (const p of previews) out.push(await deleteRepairRequest(tx, p.id, user, `bằng công cụ trên máy chủ, đã sao lưu trước ở ${b.file}`));
    return out;
  }, DELETE_TX_OPTIONS);
  for (const r of results) await deleteRepairFiles(r.storedFiles);
  for (const r of results)
    console.log(`Đã xóa ${r.code}: ${r.deleted.costs} chi phí, ${r.deleted.statusHistory} lịch sử phiếu, ${r.deleted.attachments} file, ${r.returnedMaterials} vật tư trả lại kho.`);
  console.log(`Còn lại ${await prisma.repairRequest.count()} phiếu sửa chữa.`);
}
main().then(
  () => process.exit(0),
  (e) => {
    console.error("Lỗi:", e instanceof Error ? e.message : e);
    process.exit(1);
  },
);
