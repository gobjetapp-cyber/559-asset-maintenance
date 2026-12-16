// Danh sách quyền theo từng chức năng (RBAC). Dùng chung cho máy chủ, giao diện và dữ liệu mẫu.
export const PERMISSIONS = {
  "dashboard.view": { name: "Xem tổng quan", module: "Tổng quan" },

  "asset.view": { name: "Xem tài sản", module: "Tài sản" },
  "asset.create": { name: "Thêm tài sản", module: "Tài sản" },
  "asset.edit": { name: "Sửa tài sản", module: "Tài sản" },
  "asset.delete": { name: "Xóa tài sản (chưa phát sinh lịch sử)", module: "Tài sản" },
  "asset.status": { name: "Đổi tình trạng / thanh lý tài sản", module: "Tài sản" },
  "asset.meter": { name: "Ghi số giờ chạy / số mẻ", module: "Tài sản" },
  "catalog.manage": { name: "Quản lý danh mục (nhóm, vị trí, bộ phận, nhà cung cấp)", module: "Danh mục" },

  "plan.view": { name: "Xem kế hoạch bảo trì", module: "Bảo trì" },
  "plan.create": { name: "Lập kế hoạch bảo trì", module: "Bảo trì" },
  "plan.edit": { name: "Sửa kế hoạch bảo trì", module: "Bảo trì" },
  "plan.approve": { name: "Phê duyệt kế hoạch bảo trì", module: "Bảo trì" },
  "task.view": { name: "Xem việc bảo trì", module: "Bảo trì" },
  "task.execute": { name: "Thực hiện bảo trì, làm checklist", module: "Bảo trì" },
  "task.exception": { name: "Hoàn thành ngoại lệ khi checklist chưa đủ", module: "Bảo trì" },

  "repair.view": { name: "Xem phiếu sửa chữa", module: "Sửa chữa" },
  "repair.create": { name: "Báo hỏng / tạo phiếu sửa chữa", module: "Sửa chữa" },
  "repair.accept": { name: "Tiếp nhận, phân công phiếu", module: "Sửa chữa" },
  "repair.update": { name: "Cập nhật tiến độ sửa chữa", module: "Sửa chữa" },
  "repair.approve": { name: "Nghiệm thu phiếu sửa chữa", module: "Sửa chữa" },
  "repair.cancel": { name: "Hủy phiếu sửa chữa", module: "Sửa chữa" },

  "part.view": { name: "Xem vật tư", module: "Vật tư" },
  "part.manage": { name: "Thêm/sửa vật tư", module: "Vật tư" },
  "stock.in": { name: "Nhập kho", module: "Vật tư" },
  "stock.out": { name: "Xuất kho / dùng vật tư", module: "Vật tư" },
  "stock.adjust": { name: "Điều chỉnh tồn kho", module: "Vật tư" },

  "cost.view": { name: "Xem chi phí", module: "Chi phí" },
  "cost.manage": { name: "Ghi chi phí khác", module: "Chi phí" },
  "budget.manage": { name: "Lập ngân sách", module: "Chi phí" },

  "report.view": { name: "Xem báo cáo, KPI", module: "Báo cáo" },
  "report.export": { name: "Xuất Excel / PDF", module: "Báo cáo" },

  "user.manage": { name: "Quản lý tài khoản", module: "Hệ thống" },
  "role.manage": { name: "Phân quyền vai trò", module: "Hệ thống" },
  "setting.manage": { name: "Cài đặt hệ thống", module: "Hệ thống" },
  "audit.view": { name: "Xem nhật ký thao tác", module: "Hệ thống" },
  "backup.manage": { name: "Sao lưu / phục hồi", module: "Hệ thống" },
} as const;

export type PermissionCode = keyof typeof PERMISSIONS;
export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as PermissionCode[];

export const ROLE_CODES = ["ADMIN", "MANAGER", "TECHNICIAN", "OPERATOR"] as const;
export type RoleCode = (typeof ROLE_CODES)[number];

export const ROLE_INFO: Record<RoleCode, { name: string; description: string }> = {
  ADMIN: { name: "Quản trị hệ thống", description: "Toàn quyền, quản lý tài khoản và danh mục" },
  MANAGER: { name: "Quản lý xưởng", description: "Theo dõi, phê duyệt, kiểm soát chi phí, báo cáo" },
  TECHNICIAN: { name: "Nhân viên bảo trì", description: "Làm checklist, tiếp nhận và sửa chữa, dùng vật tư" },
  OPERATOR: { name: "Nhân viên vận hành", description: "Xem máy, quét QR, báo hỏng" },
};

// Quyền mặc định theo vai trò (Admin có thể chỉnh lại trong trang Phân quyền)
export const DEFAULT_ROLE_PERMISSIONS: Record<RoleCode, PermissionCode[]> = {
  ADMIN: ALL_PERMISSIONS,
  MANAGER: ALL_PERMISSIONS.filter(
    (p) => !["user.manage", "role.manage", "setting.manage", "backup.manage"].includes(p),
  ),
  TECHNICIAN: [
    "dashboard.view",
    "asset.view",
    "asset.meter",
    "plan.view",
    "task.view",
    "task.execute",
    "repair.view",
    "repair.create",
    "repair.accept",
    "repair.update",
    "part.view",
    "stock.out",
  ],
  OPERATOR: ["asset.view", "asset.meter", "repair.view", "repair.create"],
};
