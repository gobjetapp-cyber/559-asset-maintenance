import { z } from "zod";

// Các kiểu nhập dùng chung (thông báo lỗi tiếng Việt)
export const optText = (max = 500) =>
  z
    .string()
    .trim()
    .max(max, `Tối đa ${max} ký tự`)
    .nullish()
    .transform((v) => (v ? v : null));

export const reqText = (label: string, max = 200) =>
  z.string({ error: `Nhập ${label}` }).trim().min(1, `Nhập ${label}`).max(max, `${label} tối đa ${max} ký tự`);

export const optId = z
  .union([z.number(), z.string()])
  .nullish()
  .transform((v, ctx) => {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(v);
    if (!Number.isInteger(n) || n <= 0) {
      ctx.addIssue({ code: "custom", message: "Lựa chọn không hợp lệ" });
      return z.NEVER;
    }
    return n;
  });

export const reqId = (label: string) =>
  z.union([z.number(), z.string()]).transform((v, ctx) => {
    const n = Number(v);
    if (v === "" || !Number.isInteger(n) || n <= 0) {
      ctx.addIssue({ code: "custom", message: `Chọn ${label}` });
      return z.NEVER;
    }
    return n;
  });

export const optNumber = (label: string, opts: { min?: number; int?: boolean } = {}) =>
  z
    .union([z.number(), z.string()])
    .nullish()
    .transform((v, ctx) => {
      if (v === null || v === undefined || v === "") return null;
      const n = typeof v === "number" ? v : Number(String(v).replace(/\./g, "").replace(",", "."));
      if (!Number.isFinite(n)) {
        ctx.addIssue({ code: "custom", message: `${label} phải là số` });
        return z.NEVER;
      }
      if (opts.int && !Number.isInteger(n)) {
        ctx.addIssue({ code: "custom", message: `${label} phải là số nguyên` });
        return z.NEVER;
      }
      if (opts.min !== undefined && n < opts.min) {
        ctx.addIssue({ code: "custom", message: `${label} không được nhỏ hơn ${opts.min}` });
        return z.NEVER;
      }
      return n;
    });

export const reqNumber = (label: string, opts: { min?: number; int?: boolean; gt0?: boolean } = {}) =>
  z.union([z.number(), z.string()]).transform((v, ctx) => {
    const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
    if (v === "" || !Number.isFinite(n)) {
      ctx.addIssue({ code: "custom", message: `Nhập ${label} (số)` });
      return z.NEVER;
    }
    if (opts.int && !Number.isInteger(n)) {
      ctx.addIssue({ code: "custom", message: `${label} phải là số nguyên` });
      return z.NEVER;
    }
    if (opts.gt0 && n <= 0) {
      ctx.addIssue({ code: "custom", message: `${label} phải lớn hơn 0` });
      return z.NEVER;
    }
    if (opts.min !== undefined && n < opts.min) {
      ctx.addIssue({ code: "custom", message: `${label} không được nhỏ hơn ${opts.min}` });
      return z.NEVER;
    }
    return n;
  });

/** Ngày yyyy-mm-dd → Date UTC 00:00 */
export const optDate = z
  .string()
  .nullish()
  .transform((v, ctx) => {
    if (!v) return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
    if (!m) {
      ctx.addIssue({ code: "custom", message: "Ngày không hợp lệ" });
      return z.NEVER;
    }
    return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  });

export const reqDate = (label: string) =>
  z.string({ error: `Chọn ${label}` }).transform((v, ctx) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v ?? "");
    if (!m) {
      ctx.addIssue({ code: "custom", message: `Chọn ${label}` });
      return z.NEVER;
    }
    return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  });

/** Ngày giờ (chuỗi ISO hoặc yyyy-mm-ddThh:mm theo giờ VN) */
export const optDateTime = z
  .string()
  .nullish()
  .transform((v, ctx) => {
    if (!v) return null;
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) {
      ctx.addIssue({ code: "custom", message: "Ngày giờ không hợp lệ" });
      return z.NEVER;
    }
    return d;
  });

export const codeField = (label: string) =>
  z
    .string({ error: `Nhập ${label}` })
    .trim()
    .min(1, `Nhập ${label}`)
    .max(30, `${label} tối đa 30 ký tự`)
    .regex(/^[A-Za-z0-9._\-/]+$/, `${label} chỉ gồm chữ không dấu, số và các ký tự - _ . /`)
    .transform((v) => v.toUpperCase());

export const ASSET_STATUSES = ["ACTIVE", "MAINTENANCE", "BROKEN", "STOPPED", "DISPOSED"] as const;

export const assetSchema = z.object({
  code: codeField("mã tài sản"),
  name: reqText("tên tài sản"),
  categoryId: reqId("nhóm tài sản"),
  equipmentType: optText(150),
  manufacturer: optText(150),
  model: optText(150),
  serialNumber: optText(150),
  manufactureYear: optNumber("Năm sản xuất", { int: true, min: 1950 }),
  commissionDate: optDate,
  purchaseDate: optDate,
  supplierId: optId,
  originalCost: optNumber("Nguyên giá", { min: 0 }),
  depreciationMonths: optNumber("Thời gian khấu hao", { int: true, min: 0 }),
  locationId: optId,
  departmentId: optId,
  responsibleUserId: optId,
  power: optText(100),
  specifications: optText(4000),
  maintenanceCycle: optText(200),
  runningHours: optNumber("Số giờ chạy", { min: 0 }),
  operationCycles: optNumber("Số mẻ", { int: true, min: 0 }),
  note: optText(2000),
});

export const templateSchema = z.object({
  name: reqText("tên mẫu"),
  categoryId: optId,
  description: optText(500),
  isActive: z.boolean().optional(),
  items: z
    .array(z.object({ content: reqText("nội dung kiểm tra", 500), standard: optText(500), isRequired: z.boolean().default(true) }))
    .min(1, "Mẫu phải có ít nhất 1 mục kiểm tra")
    .max(100),
});

export const FREQUENCIES = ["DAILY", "WEEKLY", "MONTHLY", "QUARTERLY", "SEMIANNUAL", "YEARLY", "RUNNING_HOURS", "CYCLES"] as const;

export const planSchema = z.object({
  assetId: reqId("thiết bị"),
  title: reqText("nội dung bảo trì", 250),
  description: optText(4000),
  frequencyType: z.enum(FREQUENCIES, { error: "Chọn chu kỳ" }),
  intervalValue: reqNumber("khoảng chu kỳ", { int: true, gt0: true }),
  startDate: reqDate("ngày bắt đầu"),
  nextDueDate: optDate,
  lastDoneMeter: optNumber("Mốc lần bảo trì gần nhất", { min: 0 }),
  remindDaysBefore: reqNumber("số ngày báo trước", { int: true, min: 0 }),
  assigneeId: optId,
  estimatedMinutes: optNumber("Thời gian dự kiến", { int: true, min: 0 }),
  materialsNote: optText(2000),
  estimatedCost: optNumber("Chi phí dự kiến", { min: 0 }),
  note: optText(2000),
  checklist: z
    .array(z.object({ content: reqText("nội dung kiểm tra", 500), standard: optText(500), isRequired: z.boolean().default(true) }))
    .max(100)
    .default([]),
  approveNow: z.boolean().optional(),
});

export const completeSchema = z.object({
  result: z.enum(["GOOD", "NEEDS_REPAIR"], { error: "Chọn kết quả" }),
  summary: optText(4000),
  laborCost: optNumber("Chi phí nhân công", { min: 0 }),
  outsourceCost: optNumber("Chi phí thuê ngoài", { min: 0 }),
  meterHours: optNumber("Số giờ chạy", { min: 0 }),
  meterCycles: optNumber("Số mẻ", { min: 0, int: true }),
  exceptionReason: optText(2000),
  createRepair: z.boolean().default(false),
});

export const repairCreateSchema = z.object({
  assetId: reqId("thiết bị"),
  detectedAt: optDateTime,
  description: reqText("mô tả sự cố", 2000),
  severity: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"], { error: "Chọn mức độ" }),
  priority: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]).optional(),
  machineStopped: z.boolean().default(true),
  departmentId: optId,
});

export const repairUpdateSchema = z.object({
  severity: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]),
  priority: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]),
  technicianId: optId,
  machineStopped: z.boolean(),
  causeCategory: z.enum(["WEAR", "OPERATION", "NO_MAINTENANCE", "ELECTRICAL", "WATER_STEAM", "MATERIAL", "EXTERNAL", "OTHER"]).nullish(),
  cause: optText(2000),
  solution: optText(2000),
  laborCost: optNumber("Chi phí nhân công", { min: 0 }),
  outsourceCost: optNumber("Chi phí thuê ngoài", { min: 0 }),
  startedAt: optDateTime,
});

export const partSchema = z.object({
  code: codeField("Mã vật tư"),
  name: reqText("tên vật tư", 200),
  groupName: optText(100),
  unit: reqText("đơn vị tính", 30),
  minQuantity: reqNumber("tồn tối thiểu", { min: 0 }),
  unitPrice: reqNumber("đơn giá", { min: 0 }),
  supplierId: optId,
  storageLocation: optText(150),
  note: optText(1000),
  isActive: z.boolean().default(true),
  assetIds: z.array(z.number().int().positive()).max(500).default([]),
  openingQuantity: optNumber("Tồn đầu kỳ", { min: 0 }),
  trackLife: z.boolean().default(false),
  expectedLifeDays: optNumber("Tuổi thọ dự kiến (ngày)", { min: 1, int: true }),
  expectedLifeHours: optNumber("Tuổi thọ dự kiến (giờ chạy)", { min: 1, int: true }),
});

export const stockSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("IN"), quantity: reqNumber("số lượng", { gt0: true }), unitPrice: optNumber("Đơn giá", { min: 0 }), supplierId: optId, updatePrice: z.boolean().default(true), note: optText(500) }),
  z.object({ type: z.literal("OUT"), quantity: reqNumber("số lượng", { gt0: true }), assetId: optId, note: reqText("lý do / nơi dùng", 500), replaceOld: z.boolean().default(true) }),
  z.object({ type: z.literal("ADJUST"), actualQuantity: reqNumber("tồn thực tế", { min: 0 }), note: reqText("lý do điều chỉnh", 500) }),
]);

/** Vật tư xuất cho phiếu sửa chữa / việc bảo trì */
export const materialSchema = z.object({ sparePartId: reqId("vật tư"), quantity: reqNumber("số lượng", { gt0: true }), replaceOld: z.boolean().default(true) });

/** Ghi nhận linh kiện đang lắp sẵn trên máy (lắp từ trước khi dùng phần mềm) */
export const installSchema = z.object({
  sparePartId: reqId("vật tư"),
  assetId: reqId("máy"),
  quantity: reqNumber("số lượng", { gt0: true }),
  installedAt: reqDate("ngày lắp"),
  note: optText(500),
});

/** Ghi tháo linh kiện ra khỏi máy */
export const removeInstallSchema = z.object({
  removedAt: reqDate("ngày tháo"),
  quantity: optNumber("Số lượng tháo", { min: 0 }),
  reason: reqText("lý do tháo", 500),
});

export const costSchema = z.object({
  assetId: optId,
  source: z.enum(["PREVENTIVE", "CORRECTIVE", "OTHER"], { error: "Chọn nguồn chi phí" }),
  category: z.enum(["MATERIAL", "LABOR", "OUTSOURCE", "REPLACEMENT", "OTHER"], { error: "Chọn loại chi phí" }),
  amount: reqNumber("số tiền", { gt0: true }),
  costDate: reqDate("ngày chi"),
  description: reqText("nội dung chi", 500),
});

export const budgetSchema = z.object({
  year: reqNumber("năm", { int: true, min: 2000 }),
  month: z.union([z.number().int().min(1).max(12), z.null()]).default(null),
  categoryId: optId,
  amount: reqNumber("số tiền", { min: 0 }),
  note: optText(500),
});

// Công cụ dụng cụ (CCDC)
export const toolSchema = z.object({
  name: reqText("tên công cụ dụng cụ", 400),
  section: optText(150),
  unit: optText(30),
  quantity: reqNumber("số lượng", { min: 0, int: true }),
  damagedQty: optNumber("Số lượng hư hỏng", { min: 0, int: true }).transform((v) => v ?? 0),
  value: optNumber("Thành tiền", { min: 0 }),
  inServiceDate: optDate,
  location: optText(300),
  usedBy: optText(150),
  status: z.enum(["IN_USE", "UNUSED", "DAMAGED", "DISPOSED"], { error: "Chọn tình trạng" }),
  note: optText(2000),
  clearReview: z.boolean().default(false),
});
