// Xóa dữ liệu mẫu (giả lập) do bộ cài tạo ra khi chạy thử, giữ nguyên dữ liệu thật.
// Chạy: npx tsx --conditions=react-server scripts/xoa-du-lieu-mau.ts       → chỉ liệt kê, không xóa
//       npx tsx --conditions=react-server scripts/xoa-du-lieu-mau.ts xoa   → xóa (nên sao lưu trước, file XOA-DU-LIEU-MAU.bat tự làm)
//
// Dữ liệu mẫu được nhận ra theo đúng mã mà prisma/seed.ts đã tạo:
//   • 16 máy mẫu MG-01…XLNT-01 cùng toàn bộ kế hoạch, việc bảo trì, phiếu sửa chữa, giờ chạy, lịch sử, chi phí, ảnh gắn với chúng
//   • 18 vật tư mẫu VT-… và phiếu nhập/xuất của chúng (chỉ khi vật tư đó chưa dùng cho máy thật)
//   • nhà cung cấp có chữ "(mẫu)"; 5 tài khoản mẫu quanly, baotri1, baotri2, vanhanh1, vanhanh2 (tên có chữ "(mẫu)" hoặc không có mã NV)
//   • ngân sách mẫu (110.000.000 đ/năm, 9.000.000 đ/tháng)
// Không đụng: tài sản cố định và CCDC thật, tài khoản nhân viên thật, admin, danh mục, mẫu checklist, cài đặt.
import "dotenv/config";

const SAMPLE_ASSETS = ["MG-01", "MG-02", "MG-03", "MG-04", "MG-05", "MS-01", "MS-02", "MS-03", "ML-01", "ML-02", "MGD-01", "MGD-02", "MNK-01", "NH-01", "XLN-01", "XLNT-01"];
const SAMPLE_PARTS = ["VT-VB6310", "VT-VB6206", "VT-CUROA-B68", "VT-CUROA-A52", "VT-PHOT45", "VT-GIOANG-CUA", "VT-VAN-NUOC", "VT-CONTACTOR", "VT-CB-NHIET", "VT-MO-BO", "VT-DAU-NEN", "VT-LOC-GIO-MNK", "VT-LUOI-XO", "VT-NI-LO", "VT-MUOI-HN", "VT-PAC", "VT-BANG-TAI", "VT-ROLE-NHIET"];
const SAMPLE_USERS = ["quanly", "baotri1", "baotri2", "vanhanh1", "vanhanh2"];
const SAMPLE_MARK = "(mẫu)";

async function main() {
  const xoa = process.argv[2] === "xoa";
  const { prisma } = await import("../src/lib/db");
  const { deleteStored } = await import("../src/lib/storage");

  const assets = await prisma.asset.findMany({ where: { code: { in: SAMPLE_ASSETS } }, select: { id: true, code: true } });
  const assetIds = assets.map((a) => a.id);
  const repairIds = (await prisma.repairRequest.findMany({ where: { assetId: { in: assetIds } }, select: { id: true } })).map((r) => r.id);
  const planIds = (await prisma.maintenancePlan.findMany({ where: { assetId: { in: assetIds } }, select: { id: true } })).map((r) => r.id);
  const taskIds = (await prisma.maintenanceTask.findMany({ where: { OR: [{ assetId: { in: assetIds } }, { planId: { in: planIds } }] }, select: { id: true } })).map((r) => r.id);

  // Phiếu nhập/xuất gắn với máy mẫu hoặc phiếu mẫu
  const linked = { OR: [{ assetId: { in: assetIds } }, { repairRequestId: { in: repairIds } }, { maintenanceTaskId: { in: taskIds } }] };
  const parts = await prisma.sparePart.findMany({ where: { code: { in: SAMPLE_PARTS } }, select: { id: true, code: true } });
  const keepParts: string[] = [];
  const delPartIds: number[] = [];
  for (const p of parts) {
    // Vật tư mẫu đã được dùng cho máy thật / phiếu thật → giữ lại, không xóa
    const real = await prisma.inventoryTransaction.count({
      where: { sparePartId: p.id, NOT: linked, OR: [{ assetId: { not: null } }, { repairRequestId: { not: null } }, { maintenanceTaskId: { not: null } }] },
    });
    if (real) keepParts.push(p.code);
    else delPartIds.push(p.id);
  }
  // Vật tư thật đã xuất cho máy mẫu: xóa phiếu sẽ làm sai tồn kho → dừng để người dùng xem
  const realPartOnSample = await prisma.inventoryTransaction.count({ where: { AND: [linked, { sparePartId: { notIn: delPartIds } }] } });
  if (realPartOnSample) throw new Error(`Có ${realPartOnSample} phiếu xuất vật tư thật cho máy mẫu. Em dừng, chưa xóa gì.`);

  const users = await prisma.user.findMany({ where: { username: { in: SAMPLE_USERS }, OR: [{ fullName: { contains: SAMPLE_MARK } }, { employeeCode: null }] }, select: { id: true, username: true } });
  const suppliers = await prisma.supplier.findMany({ where: { name: { contains: SAMPLE_MARK } }, select: { id: true, code: true } });
  const budgetWhere = {
    categoryId: null,
    OR: [
      { month: null, amount: 110000000, note: "Ngân sách bảo trì – sửa chữa cả năm" },
      { month: { not: null }, amount: 9000000, note: null },
    ],
  };
  const budgets = await prisma.budget.count({ where: budgetWhere });
  const costs = await prisma.maintenanceCost.count({ where: linked });
  const attachWhere = {
    OR: [
      { entityType: { in: ["ASSET_IMAGE", "ASSET_DOC"] }, entityId: { in: assetIds } },
      { entityType: { in: ["REPAIR_INCIDENT", "REPAIR_BEFORE", "REPAIR_AFTER"] }, entityId: { in: repairIds } },
      { entityType: "MAINTENANCE", entityId: { in: taskIds } },
    ],
  };
  const attachments = await prisma.attachment.findMany({ where: attachWhere, select: { id: true, storedName: true } });

  console.log("Dữ liệu mẫu tìm thấy:");
  console.log(`  • Máy mẫu: ${assets.length} (${assets.map((a) => a.code).join(", ") || "không có"})`);
  console.log(`  • Phiếu sửa chữa: ${repairIds.length}; kế hoạch bảo trì: ${planIds.length}; việc bảo trì: ${taskIds.length}`);
  console.log(`  • Vật tư mẫu: ${delPartIds.length}${keepParts.length ? ` (giữ lại vì đã dùng cho máy thật: ${keepParts.join(", ")})` : ""}`);
  console.log(`  • Chi phí gắn với máy/phiếu mẫu: ${costs}; ngân sách mẫu: ${budgets} dòng; ảnh/file đính kèm: ${attachments.length}`);
  console.log(`  • Nhà cung cấp mẫu: ${suppliers.length}; tài khoản mẫu: ${users.map((u) => u.username).join(", ") || "không có"}`);
  const realAssets = await prisma.asset.count({ where: { code: { notIn: SAMPLE_ASSETS } } });
  console.log(`Giữ nguyên: ${realAssets} tài sản thật, ${await prisma.tool.count()} dòng CCDC, ${(await prisma.user.count()) - users.length} tài khoản.`);

  if (!xoa) {
    console.log('\nChưa xóa gì. Thêm chữ "xoa" ở cuối lệnh để xóa.');
    return;
  }

  await prisma.$transaction(
    async (tx) => {
      const txnIds = (await tx.inventoryTransaction.findMany({ where: { OR: [linked, { sparePartId: { in: delPartIds } }] }, select: { id: true } })).map((t) => t.id);
      await tx.maintenanceMaterial.deleteMany({ where: { OR: [linked, { inventoryTransactionId: { in: txnIds } }] } });
      await tx.maintenanceCost.deleteMany({ where: linked });
      await tx.inventoryTransaction.deleteMany({ where: { id: { in: txnIds } } });
      await tx.repairRecord.deleteMany({ where: { repairRequestId: { in: repairIds } } });
      await tx.repairStatusHistory.deleteMany({ where: { repairRequestId: { in: repairIds } } });
      await tx.repairRequest.deleteMany({ where: { id: { in: repairIds } } });
      await tx.maintenanceRecord.deleteMany({ where: { OR: [{ taskId: { in: taskIds } }, { assetId: { in: assetIds } }] } });
      await tx.maintenanceTask.deleteMany({ where: { id: { in: taskIds } } });
      await tx.maintenancePlan.deleteMany({ where: { id: { in: planIds } } });
      await tx.assetStatusHistory.deleteMany({ where: { assetId: { in: assetIds } } });
      await tx.assetMeterReading.deleteMany({ where: { assetId: { in: assetIds } } });
      await tx.attachment.deleteMany({ where: attachWhere });
      await tx.asset.deleteMany({ where: { id: { in: assetIds } } });
      await tx.sparePart.deleteMany({ where: { id: { in: delPartIds } } });
      await tx.budget.deleteMany({ where: budgetWhere });
      // Thông báo trỏ tới phiếu / máy / vật tư đã xóa
      const links = [
        ...repairIds.map((id) => `/sua-chua/${id}`),
        ...planIds.map((id) => `/ke-hoach/${id}`),
        ...taskIds.map((id) => `/viec-bao-tri/${id}`),
        ...delPartIds.map((id) => `/vat-tu/${id}`),
        ...assetIds.map((id) => `/tai-san/${id}`),
      ];
      await tx.notification.deleteMany({ where: { OR: [{ link: { in: links } }, { dedupeKey: { startsWith: "budget-" } }] } });
      // Nhà cung cấp mẫu còn được dùng ở nơi khác thì giữ
      for (const s of suppliers) {
        const used = (await tx.asset.count({ where: { supplierId: s.id } })) + (await tx.sparePart.count({ where: { supplierId: s.id } })) + (await tx.inventoryTransaction.count({ where: { supplierId: s.id } }));
        if (!used) await tx.supplier.delete({ where: { id: s.id } });
      }
      await tx.user.deleteMany({ where: { id: { in: users.map((u) => u.id) } } });
      // Bộ đếm mã: mã nào không còn phiếu nào thì đếm lại từ 1
      const seqs = await tx.codeSequence.findMany();
      for (const s of seqs) {
        const p = { startsWith: `${s.key}-` };
        const n =
          (await tx.repairRequest.count({ where: { code: p } })) +
          (await tx.maintenancePlan.count({ where: { code: p } })) +
          (await tx.maintenanceTask.count({ where: { code: p } })) +
          (await tx.inventoryTransaction.count({ where: { code: p } })) +
          (await tx.sparePart.count({ where: { code: p } })) +
          (await tx.tool.count({ where: { code: p } }));
        if (!n) await tx.codeSequence.delete({ where: { key: s.key } });
      }
      const admin = await tx.user.findFirst({ where: { username: "admin" }, select: { id: true } });
      await tx.auditLog.create({
        data: {
          userId: admin?.id ?? null,
          action: "DELETE_SAMPLE_DATA",
          description: `Xóa dữ liệu mẫu: ${assets.length} máy, ${repairIds.length} phiếu sửa chữa, ${taskIds.length} việc bảo trì, ${delPartIds.length} vật tư, ${users.length} tài khoản mẫu`,
        },
      });
    },
    { timeout: 120000, maxWait: 20000 },
  );
  for (const a of attachments) await deleteStored(a.storedName);
  console.log(`\nĐã xóa dữ liệu mẫu. Còn lại ${await prisma.asset.count()} tài sản, ${await prisma.repairRequest.count()} phiếu sửa chữa, ${await prisma.sparePart.count()} vật tư.`);
}
main().then(
  () => process.exit(0),
  (e) => {
    console.error("Lỗi:", e instanceof Error ? e.message : e);
    process.exit(1);
  },
);
