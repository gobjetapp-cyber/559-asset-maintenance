// Nhãn tiếng Việt cho các giá trị trong hệ thống (dùng chung giao diện và xuất file)

export const ASSET_STATUS = {
  ACTIVE: { label: "Đang hoạt động", color: "green" },
  MAINTENANCE: { label: "Đang bảo trì", color: "amber" },
  BROKEN: { label: "Đang hỏng", color: "red" },
  STOPPED: { label: "Ngừng hoạt động", color: "slate" },
  DISPOSED: { label: "Đã thanh lý", color: "zinc" },
} as const;
export type AssetStatusKey = keyof typeof ASSET_STATUS;

export const FREQUENCY = {
  DAILY: { label: "Hằng ngày", unit: "ngày" },
  WEEKLY: { label: "Hằng tuần", unit: "tuần" },
  MONTHLY: { label: "Hằng tháng", unit: "tháng" },
  QUARTERLY: { label: "Hằng quý", unit: "quý" },
  SEMIANNUAL: { label: "6 tháng", unit: "lần 6 tháng" },
  YEARLY: { label: "Hằng năm", unit: "năm" },
  RUNNING_HOURS: { label: "Theo giờ chạy", unit: "giờ chạy" },
  CYCLES: { label: "Theo số mẻ / chu kỳ", unit: "mẻ" },
} as const;
export type FrequencyKey = keyof typeof FREQUENCY;

export const PLAN_STATUS = {
  DRAFT: { label: "Chờ duyệt", color: "amber" },
  APPROVED: { label: "Đang áp dụng", color: "green" },
  PAUSED: { label: "Tạm dừng", color: "slate" },
  CANCELLED: { label: "Đã hủy", color: "zinc" },
} as const;

export const TASK_STATUS = {
  PENDING: { label: "Chờ thực hiện", color: "blue" },
  IN_PROGRESS: { label: "Đang thực hiện", color: "amber" },
  COMPLETED: { label: "Hoàn thành", color: "green" },
  SKIPPED: { label: "Bỏ qua", color: "slate" },
  CANCELLED: { label: "Đã hủy", color: "zinc" },
} as const;

export const CHECK_RESULT = {
  PENDING: { label: "Chưa kiểm", color: "slate" },
  PASS: { label: "Đạt", color: "green" },
  FAIL: { label: "Không đạt", color: "red" },
  NA: { label: "Không áp dụng", color: "zinc" },
} as const;

export const SEVERITY = {
  LOW: { label: "Nhẹ", color: "slate" },
  MEDIUM: { label: "Trung bình", color: "blue" },
  HIGH: { label: "Nặng", color: "amber" },
  CRITICAL: { label: "Nghiêm trọng", color: "red" },
} as const;

export const PRIORITY = {
  LOW: { label: "Thấp", color: "slate" },
  NORMAL: { label: "Bình thường", color: "blue" },
  HIGH: { label: "Cao", color: "amber" },
  URGENT: { label: "Khẩn cấp", color: "red" },
} as const;

export const REPAIR_STATUS = {
  NEW: { label: "Mới tạo", color: "blue" },
  WAITING_ACCEPT: { label: "Chờ tiếp nhận", color: "amber" },
  IN_PROGRESS: { label: "Đang xử lý", color: "indigo" },
  WAITING_PARTS: { label: "Chờ vật tư", color: "orange" },
  WAITING_ACCEPTANCE: { label: "Chờ nghiệm thu", color: "purple" },
  COMPLETED: { label: "Đã hoàn thành", color: "green" },
  CANCELLED: { label: "Đã hủy", color: "zinc" },
} as const;
export type RepairStatusKey = keyof typeof REPAIR_STATUS;

export const FAILURE_CAUSE = {
  WEAR: "Hao mòn tự nhiên",
  OPERATION: "Vận hành sai cách",
  NO_MAINTENANCE: "Thiếu bảo trì",
  ELECTRICAL: "Sự cố điện",
  WATER_STEAM: "Nước / hơi / khí nén",
  MATERIAL: "Linh kiện kém chất lượng",
  EXTERNAL: "Tác động bên ngoài",
  OTHER: "Khác",
} as const;

export const TXN_TYPE = {
  IN: { label: "Nhập kho", color: "green" },
  OUT: { label: "Xuất kho", color: "red" },
  ADJUST: { label: "Điều chỉnh", color: "amber" },
} as const;

export const COST_SOURCE = {
  PREVENTIVE: "Bảo trì định kỳ",
  CORRECTIVE: "Sửa chữa đột xuất",
  OTHER: "Khác",
} as const;

export const COST_CATEGORY = {
  MATERIAL: "Vật tư",
  LABOR: "Nhân công",
  OUTSOURCE: "Thuê ngoài",
  REPLACEMENT: "Thay thế thiết bị",
  OTHER: "Khác",
} as const;

export function labelOf<T extends Record<string, { label: string } | string>>(map: T, key: string | null | undefined) {
  if (!key) return "";
  const v = map[key as keyof T];
  if (!v) return key;
  return typeof v === "string" ? v : (v as { label: string }).label;
}

export const TOOL_STATUS = {
  IN_USE: { label: "Đang dùng", color: "green" },
  UNUSED: { label: "Không dùng", color: "slate" },
  DAMAGED: { label: "Hư hỏng", color: "red" },
  DISPOSED: { label: "Đã thanh lý", color: "zinc" },
} as const;
