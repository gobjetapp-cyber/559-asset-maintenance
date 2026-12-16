/* eslint-disable @typescript-eslint/no-explicit-any */
// Dữ liệu mẫu (giả lập) cho Xưởng giặt 559. Chỉ chạy khi database còn trống.
// Admin sửa/xóa được toàn bộ dữ liệu này trên giao diện.
import "dotenv/config";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, Prisma } from "../src/generated/prisma/client";
import { PERMISSIONS, ALL_PERMISSIONS, DEFAULT_ROLE_PERMISSIONS, ROLE_INFO, ROLE_CODES } from "../src/lib/permissions";
import { addDays, addMonths, dayOnly, nextCalendarDue } from "../src/lib/schedule";
import type { FrequencyKey } from "../src/lib/labels";
import { parseStaffWorkbook, STAFF_DEPTS, usernameFor } from "../src/lib/staff-import";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });

// Bộ sinh số ngẫu nhiên cố định → lần nào chạy cũng ra cùng dữ liệu
let seedState = 559;
function rand() {
  seedState |= 0;
  seedState = (seedState + 0x6d2b79f5) | 0;
  let t = Math.imul(seedState ^ (seedState >>> 15), 1 | seedState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const randInt = (a: number, b: number) => a + Math.floor(rand() * (b - a + 1));
const pick = <T>(arr: T[]) => arr[Math.floor(rand() * arr.length)];
const round1000 = (n: number) => Math.round(n / 1000) * 1000;

const NOW = new Date();
const TODAY = dayOnly(NOW);
const HISTORY_START = addMonths(TODAY, -12);
const LABOR_RATE = 60000; // đ/giờ công
const HOURS_PER_DAY = 16;
// SEED_SAMPLE=0: bắt đầu sạch cho máy xưởng – chỉ tạo cài đặt, vai trò, danh mục, mẫu checklist, tài khoản admin
// (và nhân sự thật nếu có STAFF_FILE). Không tạo máy mẫu, vật tư mẫu, lịch sử giả.
const SAMPLE = process.env.SEED_SAMPLE !== "0";

const seq: Record<string, number> = {};
function code(prefix: string, d?: Date) {
  const key = d ? `${prefix}-${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, "0")}` : prefix;
  seq[key] = (seq[key] ?? 0) + 1;
  return `${key}-${String(seq[key]).padStart(4, "0")}`;
}
// Thời điểm trong ngày (giờ VN) cho một ngày DATE
function at(day: Date, hour: number, minute = 0) {
  return new Date(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), hour, minute);
}

async function main() {
  const existing = await prisma.user.count();
  if (existing > 0) {
    console.log("Database đã có dữ liệu – bỏ qua seed. (Muốn làm lại từ đầu: npm run db:reset)");
    return;
  }
  console.log(SAMPLE ? "Đang tạo dữ liệu mẫu…" : "Đang khởi tạo (không có dữ liệu mẫu)…");

  // ───── Cài đặt ─────
  await prisma.setting.createMany({
    data: [
      { key: "company_name", value: "Xưởng giặt 559", description: "Tên đơn vị hiển thị trên phiếu in" },
      { key: "hours_per_day", value: String(HOURS_PER_DAY), description: "Số giờ chạy chuẩn của máy mỗi ngày (tính KPI, dự báo bảo trì theo giờ chạy)" },
      { key: "cycles_per_day", value: "18", description: "Số mẻ trung bình mỗi ngày (dự báo bảo trì theo số mẻ)" },
      { key: "remind_days", value: "3", description: "Số ngày cảnh báo trước hạn bảo trì (mặc định cho kế hoạch mới)" },
      { key: "labor_rate", value: String(LABOR_RATE), description: "Đơn giá nhân công nội bộ (đồng/giờ) để tự tính chi phí nhân công" },
      { key: "public_base_url", value: "", description: "Địa chỉ web của phần mềm dùng in mã QR (để trống = lấy địa chỉ đang mở)" },
    ],
  });

  // ───── Quyền & vai trò ─────
  await prisma.permission.createMany({
    data: ALL_PERMISSIONS.map((c) => ({ code: c, name: PERMISSIONS[c].name, module: PERMISSIONS[c].module })),
  });
  const perms = await prisma.permission.findMany();
  const permId = Object.fromEntries(perms.map((p) => [p.code, p.id]));
  const roles: Record<string, number> = {};
  for (const rc of ROLE_CODES) {
    const r = await prisma.role.create({
      data: { code: rc, name: ROLE_INFO[rc].name, description: ROLE_INFO[rc].description, isSystem: true },
    });
    roles[rc] = r.id;
    await prisma.rolePermission.createMany({
      data: DEFAULT_ROLE_PERMISSIONS[rc].map((p) => ({ roleId: r.id, permissionId: permId[p] })),
    });
  }

  // ───── Danh mục ─────
  // Bộ phận theo danh sách nhân sự của xưởng
  const dept: Record<string, number> = {};
  for (const d of Object.values(STAFF_DEPTS)) dept[d.code] = (await prisma.department.create({ data: { code: d.code, name: d.name } })).id;
  // Tên gọi cũ trong dữ liệu mẫu → bộ phận thật
  Object.assign(dept, { SAY: dept.GIAT, LAGAP: dept.UI, BT: dept.KT, PT: dept.KT });

  const locData = [
    ["KV-GIAT", "Khu giặt"],
    ["KV-SAY", "Khu sấy"],
    ["KV-LA", "Khu là – gấp"],
    ["P-LOHOI", "Phòng nồi hơi"],
    ["P-KHINEN", "Phòng máy nén khí"],
    ["KV-NUOC", "Khu xử lý nước cấp"],
    ["KV-NUOCTHAI", "Khu xử lý nước thải"],
    ["KHO", "Kho vật tư"],
  ];
  const loc: Record<string, number> = {};
  for (const [c, n] of locData) loc[c] = (await prisma.location.create({ data: { code: c, name: n } })).id;

  const supData = [
    ["NCC01", "Công ty Thiết bị Giặt là Miền Trung (mẫu)", "0236 3000 001"],
    ["NCC02", "Công ty Điện – Tự động hóa Sông Hàn (mẫu)", "0236 3000 002"],
    ["NCC03", "Cửa hàng Vòng bi – Dây curoa Hòa Khánh (mẫu)", "0905 000 003"],
    ["NCC04", "Công ty Nồi hơi & Xử lý nước Đà Nẵng (mẫu)", "0236 3000 004"],
  ];
  const sup: Record<string, number> = {};
  for (const [c, n, p] of SAMPLE ? supData : []) sup[c] = (await prisma.supplier.create({ data: { code: c, name: n, phone: p } })).id;

  const catData: [string, string][] = [
    ["MGCN", "Máy giặt công nghiệp"],
    ["MGV", "Máy giặt vắt"],
    ["MSCN", "Máy sấy công nghiệp"],
    ["MLL", "Máy là lô"],
    ["MLP", "Máy là phẳng"],
    ["MGD", "Máy gấp đồ"],
    ["MTF", "Máy thổi form"],
    ["MNK", "Máy nén khí"],
    ["NH", "Nồi hơi"],
    ["HTCH", "Hệ thống cấp hơi"],
    ["XLN", "Hệ thống xử lý nước"],
    ["XLNT", "Hệ thống xử lý nước thải"],
    ["HTD", "Hệ thống điện"],
    ["HTCN", "Hệ thống cấp nước"],
    ["HTTG", "Hệ thống thông gió"],
    ["XD", "Xe đẩy và thiết bị vận chuyển"],
    ["KHAC", "Thiết bị phụ trợ khác"],
  ];
  const cat: Record<string, number> = {};
  for (const [i, [c, n]] of catData.entries())
    cat[c] = (await prisma.assetCategory.create({ data: { code: c, name: n, sortOrder: i + 1 } })).id;

  // ───── Người dùng ─────
  const initialPassword = process.env.SEED_PASSWORD || `X559-${randomBytes(4).toString("hex")}`;
  const pwHash = await bcrypt.hash(initialPassword, 10);
  const userData = [
    ["admin", "Quản trị hệ thống", "ADMIN", "QL"],
    // Tài khoản mẫu để chạy thử (lịch sử mẫu gắn với các tài khoản này, không gắn với nhân viên thật)
    ["quanly", "Quản lý (mẫu)", "MANAGER", "QL"],
    ["baotri1", "Kỹ thuật 1 (mẫu)", "TECHNICIAN", "BT"],
    ["baotri2", "Kỹ thuật 2 (mẫu)", "TECHNICIAN", "BT"],
    ["vanhanh1", "Vận hành Giặt (mẫu)", "OPERATOR", "GIAT"],
    ["vanhanh2", "Vận hành Ủi quấn (mẫu)", "OPERATOR", "LAGAP"],
  ];
  if (!SAMPLE) userData.splice(1);
  const user: Record<string, number> = {};
  for (const [u, n, r, d] of userData)
    user[u] = (
      await prisma.user.create({
        data: { username: u, fullName: n, passwordHash: pwHash, roleId: roles[r], departmentId: dept[d], mustChangePassword: true },
      })
    ).id;
  const techs = [user.baotri1, user.baotri2];

  // Nhân sự thật từ file "Báo cáo nhân sự" (đường dẫn trong biến STAFF_FILE). Không có file thì bỏ qua.
  let staffCount = 0;
  if (process.env.STAFF_FILE && existsSync(process.env.STAFF_FILE)) {
    const { rows } = await parseStaffWorkbook(readFileSync(process.env.STAFF_FILE));
    for (const r of rows.filter((x) => x.role)) {
      await prisma.user.create({
        data: { username: usernameFor(r.employeeCode), fullName: r.fullName, employeeCode: r.employeeCode, jobTitle: r.jobTitle, roleId: roles[r.role!], departmentId: r.deptCode ? dept[r.deptCode] : null, passwordHash: pwHash, mustChangePassword: true },
      });
      staffCount++;
    }
  }

  // ───── Mẫu checklist theo loại máy ─────
  type Item = [string, string?, boolean?];
  const templates: Record<string, { name: string; items: Item[] }> = {
    MGCN: {
      name: "Checklist bảo trì máy giặt công nghiệp",
      items: [
        ["Dây curoa", "Không nứt, không trượt; độ căng đúng tiêu chuẩn"],
        ["Vòng bi", "Không kêu lạ, không nóng bất thường; bơm mỡ đúng loại"],
        ["Động cơ", "Nhiệt độ, dòng điện trong giới hạn; không rung"],
        ["Hệ thống cấp nước", "Đủ áp, không rò rỉ đường ống"],
        ["Van cấp nước", "Đóng mở đúng, không kẹt, không rò"],
        ["Hệ thống xả", "Van xả thông, không tắc, không rò"],
        ["Phớt và gioăng", "Gioăng cửa kín, phớt trục không rò nước"],
        ["Độ rung", "Rung khi vắt trong giới hạn, giảm chấn tốt"],
        ["Hệ thống điện", "Siết đầu cốt, kiểm tra tiếp địa, aptomat"],
        ["Hệ thống điều khiển", "Màn hình, chương trình, nút dừng khẩn hoạt động đúng"],
        ["Vệ sinh lồng giặt, bộ lọc", "Sạch cặn, không vật lạ", false],
      ],
    },
    MSCN: {
      name: "Checklist bảo trì máy sấy công nghiệp",
      items: [
        ["Bộ truyền động", "Dây curoa, con lăn đỡ lồng không mòn bất thường"],
        ["Quạt gió", "Cánh quạt sạch, không rung, vòng bi tốt"],
        ["Bộ lọc xơ vải", "Vệ sinh sạch, lưới lọc không rách"],
        ["Hệ thống gia nhiệt", "Dàn nhiệt/van hơi hoạt động, không rò"],
        ["Cảm biến nhiệt độ", "Đo chính xác, so với nhiệt kế chuẩn"],
        ["Đường ống thoát khí", "Thông thoáng, không tích xơ vải"],
        ["Hệ thống điện", "Siết đầu cốt, kiểm tra contactor, tiếp địa"],
      ],
    },
    MLL: {
      name: "Checklist bảo trì máy là lô",
      items: [
        ["Bề mặt lô", "Không trầy xước, không bám cặn; bọc lô (nỉ/lò xo) tốt"],
        ["Hệ thống gia nhiệt", "Nhiệt độ lô đạt và đều"],
        ["Dây curoa và xích truyền động", "Căng đúng, tra dầu xích"],
        ["Vòng bi", "Không kêu, bơm mỡ"],
        ["Hệ thống điều khiển", "Tốc độ, nhiệt độ cài đặt đúng"],
        ["Cơ cấu an toàn", "Thanh chắn tay, nút dừng khẩn hoạt động"],
      ],
    },
    MGD: {
      name: "Checklist bảo trì máy gấp đồ",
      items: [
        ["Băng tải", "Không lệch, không rách, độ căng đúng"],
        ["Cảm biến quang", "Vệ sinh mắt đọc, nhận đúng"],
        ["Cơ cấu gấp", "Dao gấp/cánh gấp hoạt động đều"],
        ["Hệ thống khí nén", "Áp suất đúng, không rò, xi lanh êm"],
        ["Hệ thống điện – điều khiển", "Chương trình gấp đúng, nút dừng khẩn"],
      ],
    },
    MNK: {
      name: "Checklist bảo trì máy nén khí",
      items: [
        ["Dầu máy nén", "Mức dầu trong khoảng cho phép, màu dầu"],
        ["Lọc gió", "Vệ sinh / thay theo giờ chạy"],
        ["Lọc tách dầu", "Chênh áp trong giới hạn"],
        ["Xả nước bình chứa", "Xả hết nước ngưng"],
        ["Dây curoa", "Căng đúng, không nứt"],
        ["Áp suất và nhiệt độ làm việc", "Trong giới hạn nhà sản xuất"],
      ],
    },
    NH: {
      name: "Checklist bảo trì nồi hơi",
      items: [
        ["Van an toàn", "Thử xả, không kẹt; còn hạn kiểm định"],
        ["Áp kế, ống thủy", "Hiển thị đúng, rõ ràng"],
        ["Đầu đốt / buồng đốt", "Ngọn lửa ổn định, vệ sinh muội"],
        ["Bơm cấp nước", "Hoạt động bình thường, không rò"],
        ["Xả đáy", "Xả đáy định kỳ theo quy trình"],
        ["Đường ống hơi", "Không rò hơi, bảo ôn tốt"],
        ["Tủ điện điều khiển", "Các bảo vệ (mực nước thấp, quá áp) hoạt động"],
      ],
    },
    XLN: {
      name: "Checklist bảo trì hệ thống xử lý nước cấp",
      items: [
        ["Cột lọc", "Rửa ngược định kỳ, chênh áp bình thường"],
        ["Cột làm mềm", "Hoàn nguyên muối, kiểm tra độ cứng đầu ra"],
        ["Bơm cấp", "Không rò, không kêu"],
        ["Đồng hồ áp", "Hiển thị đúng"],
        ["Bồn chứa", "Sạch, không rêu"],
      ],
    },
    XLNT: {
      name: "Checklist bảo trì hệ thống xử lý nước thải",
      items: [
        ["Song chắn rác", "Vớt rác, không tắc"],
        ["Bơm chìm", "Hoạt động, phao điều khiển đúng"],
        ["Máy thổi khí", "Chạy êm, lọc gió sạch"],
        ["Hóa chất", "Đủ lượng, bơm định lượng hoạt động"],
        ["Chất lượng nước đầu ra", "Đo pH, quan sát màu, mùi"],
      ],
    },
  };
  const templateItems: Record<string, Item[]> = {};
  for (const [c, t] of Object.entries(templates)) {
    templateItems[c] = t.items;
    await prisma.checklistTemplate.create({
      data: {
        categoryId: cat[c],
        name: t.name,
        items: {
          create: t.items.map(([content, standard, req], i) => ({
            sortOrder: i + 1,
            content,
            standard: standard ?? null,
            isRequired: req ?? true,
          })),
        },
      },
    });
  }

  // Ghi nhật ký + file mật khẩu ban đầu (dùng cho cả 2 chế độ)
  async function finish() {
    await prisma.auditLog.create({ data: { userId: user.admin, action: "SEED", description: SAMPLE ? "Tạo dữ liệu mẫu ban đầu" : "Khởi tạo phần mềm (không có dữ liệu mẫu)" } });

    // Ghi mật khẩu ban đầu ra file riêng (không in ra màn hình, không đưa lên GitHub)
    const file = path.join(process.cwd(), "MAT_KHAU_BAN_DAU.txt");
    writeFileSync(
      file,
      [
        "MẬT KHẨU BAN ĐẦU – 559 ASSET & MAINTENANCE",
        "Mọi tài khoản dùng chung mật khẩu này lần đầu; hệ thống buộc đổi mật khẩu khi đăng nhập.",
        "Xóa file này sau khi đã đổi mật khẩu.",
        "",
        `Mật khẩu: ${initialPassword}`,
        "",
        "Tài khoản:",
        ...userData.map(([u, n, r]) => `  ${u.padEnd(10)} – ${n} (${ROLE_INFO[r as keyof typeof ROLE_INFO].name})`),
        "",
        staffCount
          ? `Nhân sự thật: ${staffCount} tài khoản, tên đăng nhập = nv + mã số nhân viên (ví dụ nv185). Xem danh sách ở trang Người dùng.`
          : "Chưa nhập nhân sự thật: vào Người dùng → Nhập từ danh sách nhân sự.",
        "",
      ].join("\r\n"),
      "utf8",
    );
    console.log(SAMPLE ? "Xong dữ liệu mẫu." : "Xong khởi tạo (không có dữ liệu mẫu)." + " Mật khẩu ban đầu đã ghi vào file MAT_KHAU_BAN_DAU.txt");
  }

  if (!SAMPLE) {
    await finish();
    return;
  }

  // ───── Vật tư ─────
  type Part = { code: string; name: string; group: string; unit: string; min: number; price: number; sup: string; initial: number };
  const partList: Part[] = [
    { code: "VT-VB6310", name: "Vòng bi 6310-2RS", group: "Vòng bi", unit: "Cái", min: 4, price: 320000, sup: "NCC03", initial: 14 },
    { code: "VT-VB6206", name: "Vòng bi 6206-2RS", group: "Vòng bi", unit: "Cái", min: 6, price: 95000, sup: "NCC03", initial: 20 },
    { code: "VT-CUROA-B68", name: "Dây curoa B68", group: "Dây curoa", unit: "Sợi", min: 4, price: 145000, sup: "NCC03", initial: 16 },
    { code: "VT-CUROA-A52", name: "Dây curoa A52", group: "Dây curoa", unit: "Sợi", min: 4, price: 85000, sup: "NCC03", initial: 12 },
    { code: "VT-PHOT45", name: "Phớt chặn nước trục 45mm", group: "Phớt – gioăng", unit: "Cái", min: 3, price: 180000, sup: "NCC01", initial: 10 },
    { code: "VT-GIOANG-CUA", name: "Gioăng cửa máy giặt 100kg", group: "Phớt – gioăng", unit: "Cái", min: 2, price: 1250000, sup: "NCC01", initial: 4 },
    { code: "VT-VAN-NUOC", name: "Van điện từ cấp nước 1\"", group: "Van", unit: "Cái", min: 2, price: 650000, sup: "NCC01", initial: 6 },
    { code: "VT-CONTACTOR", name: "Contactor 3 pha 32A", group: "Điện", unit: "Cái", min: 2, price: 540000, sup: "NCC02", initial: 6 },
    { code: "VT-CB-NHIET", name: "Cảm biến nhiệt độ PT100", group: "Điện", unit: "Cái", min: 2, price: 420000, sup: "NCC02", initial: 5 },
    { code: "VT-MO-BO", name: "Mỡ bôi trơn chịu nhiệt", group: "Dầu mỡ", unit: "Kg", min: 3, price: 160000, sup: "NCC03", initial: 25 },
    { code: "VT-DAU-NEN", name: "Dầu máy nén khí", group: "Dầu mỡ", unit: "Lít", min: 8, price: 210000, sup: "NCC04", initial: 40 },
    { code: "VT-LOC-GIO-MNK", name: "Lọc gió máy nén khí", group: "Lọc", unit: "Cái", min: 2, price: 380000, sup: "NCC04", initial: 8 },
    { code: "VT-LUOI-XO", name: "Lưới lọc xơ vải máy sấy", group: "Lọc", unit: "Tấm", min: 2, price: 450000, sup: "NCC01", initial: 6 },
    { code: "VT-NI-LO", name: "Nỉ bọc lô máy là", group: "Vật tư máy là", unit: "Mét", min: 5, price: 690000, sup: "NCC01", initial: 12 },
    { code: "VT-MUOI-HN", name: "Muối hoàn nguyên làm mềm nước", group: "Hóa chất", unit: "Bao 25kg", min: 10, price: 175000, sup: "NCC04", initial: 60 },
    { code: "VT-PAC", name: "Hóa chất PAC xử lý nước thải", group: "Hóa chất", unit: "Kg", min: 25, price: 18000, sup: "NCC04", initial: 300 },
    { code: "VT-BANG-TAI", name: "Băng tải máy gấp", group: "Vật tư máy gấp", unit: "Mét", min: 2, price: 820000, sup: "NCC01", initial: 6 },
    { code: "VT-ROLE-NHIET", name: "Rơ le nhiệt 25A", group: "Điện", unit: "Cái", min: 2, price: 310000, sup: "NCC02", initial: 4 },
  ];
  const part: Record<string, { id: number; qty: number; price: number }> = {};
  for (const p of partList) {
    const created = await prisma.sparePart.create({
      data: {
        code: p.code,
        name: p.name,
        groupName: p.group,
        unit: p.unit,
        minQuantity: p.min,
        unitPrice: p.price,
        supplierId: sup[p.sup],
        storageLocation: `Kệ ${pick(["A", "B", "C"])}${randInt(1, 6)}`,
        quantityOnHand: 0,
      },
    });
    part[p.code] = { id: created.id, qty: 0, price: p.price };
    await stockIn(p.code, p.initial, HISTORY_START, sup[p.sup], "Tồn đầu kỳ");
  }

  async function stockIn(partCode: string, qty: number, when: Date, supplierId: number | null, note: string) {
    const p = part[partCode];
    const before = p.qty;
    p.qty += qty;
    await prisma.inventoryTransaction.create({
      data: {
        code: code("NK", when),
        sparePartId: p.id,
        type: "IN",
        quantity: qty,
        unitPrice: p.price,
        totalAmount: qty * p.price,
        balanceBefore: before,
        balanceAfter: p.qty,
        supplierId,
        note,
        performedById: user.quanly,
        createdAt: at(when, 8, 30),
      },
    });
  }

  // Xuất vật tư cho phiếu sửa / việc bảo trì: tự nhập thêm nếu thiếu (mô phỏng mua bổ sung)
  async function consumeMaterial(
    partCode: string,
    qty: number,
    when: Date,
    assetId: number,
    ref: { repairRequestId?: number; maintenanceTaskId?: number; source: "PREVENTIVE" | "CORRECTIVE" },
  ) {
    const p = part[partCode];
    if (p.qty < qty) {
      const meta = partList.find((x) => x.code === partCode)!;
      await stockIn(partCode, Math.max(qty, meta.min * 2), addDays(dayOnly(when), -1), sup[meta.sup], "Mua bổ sung");
    }
    const before = p.qty;
    p.qty -= qty;
    const txn = await prisma.inventoryTransaction.create({
      data: {
        code: code("XK", when),
        sparePartId: p.id,
        type: "OUT",
        quantity: -qty,
        unitPrice: p.price,
        totalAmount: qty * p.price,
        balanceBefore: before,
        balanceAfter: p.qty,
        assetId,
        repairRequestId: ref.repairRequestId,
        maintenanceTaskId: ref.maintenanceTaskId,
        note: ref.repairRequestId ? "Xuất cho phiếu sửa chữa" : "Xuất cho bảo trì định kỳ",
        performedById: pick(techs),
        createdAt: when,
      },
    });
    await prisma.maintenanceMaterial.create({
      data: {
        sparePartId: p.id,
        assetId,
        repairRequestId: ref.repairRequestId,
        maintenanceTaskId: ref.maintenanceTaskId,
        inventoryTransactionId: txn.id,
        quantity: qty,
        unitPrice: p.price,
        totalCost: qty * p.price,
        createdAt: when,
      },
    });
    return qty * p.price;
  }

  // ───── Tài sản ─────
  type AssetDef = {
    code: string; name: string; cat: string; type: string; maker: string; model: string; year: number;
    commission: string; cost: number; deprMonths: number; loc: string; dept: string; power: string; specs: string; cycle: string;
  };
  const washerSpecs = (kg: number) => `Khối lượng giặt: ${kg} kg/mẻ\nTốc độ vắt: 750 vòng/phút\nNguồn: 380V – 3 pha\nGia nhiệt: hơi nước`;
  const assetDefs: AssetDef[] = [
    { code: "MG-01", name: "Máy giặt công nghiệp 100kg số 1", cat: "MGCN", type: "Máy giặt vắt cửa trước", maker: "Electrolux Professional", model: "WH6-100", year: 2019, commission: "2019-08-15", cost: 685000000, deprMonths: 96, loc: "KV-GIAT", dept: "GIAT", power: "11 kW", specs: washerSpecs(100), cycle: "Hằng tháng + 2.000 giờ chạy" },
    { code: "MG-02", name: "Máy giặt công nghiệp 100kg số 2", cat: "MGCN", type: "Máy giặt vắt cửa trước", maker: "Electrolux Professional", model: "WH6-100", year: 2019, commission: "2019-08-15", cost: 685000000, deprMonths: 96, loc: "KV-GIAT", dept: "GIAT", power: "11 kW", specs: washerSpecs(100), cycle: "Hằng tháng" },
    { code: "MG-03", name: "Máy giặt công nghiệp 50kg số 3", cat: "MGCN", type: "Máy giặt vắt cửa trước", maker: "Primus", model: "FX500", year: 2020, commission: "2021-03-01", cost: 420000000, deprMonths: 96, loc: "KV-GIAT", dept: "GIAT", power: "7,5 kW", specs: washerSpecs(50), cycle: "Hằng tháng" },
    { code: "MG-04", name: "Máy giặt công nghiệp 50kg số 4", cat: "MGCN", type: "Máy giặt vắt cửa trước", maker: "Primus", model: "FX500", year: 2022, commission: "2022-06-10", cost: 455000000, deprMonths: 96, loc: "KV-GIAT", dept: "GIAT", power: "7,5 kW", specs: washerSpecs(50), cycle: "Hằng tháng" },
    { code: "MG-05", name: "Máy giặt công nghiệp 30kg số 5", cat: "MGCN", type: "Máy giặt vắt cửa trước", maker: "Girbau", model: "HS-6032", year: 2023, commission: "2023-09-05", cost: 310000000, deprMonths: 96, loc: "KV-GIAT", dept: "GIAT", power: "5,5 kW", specs: washerSpecs(30), cycle: "Hằng tháng" },
    { code: "MS-01", name: "Máy sấy công nghiệp 100kg số 1", cat: "MSCN", type: "Máy sấy thùng quay", maker: "Electrolux Professional", model: "TD6-100", year: 2019, commission: "2019-08-20", cost: 390000000, deprMonths: 96, loc: "KV-SAY", dept: "SAY", power: "3 kW + hơi", specs: "Khối lượng sấy: 100 kg/mẻ\nGia nhiệt: hơi bão hòa 6 bar\nNguồn: 380V – 3 pha", cycle: "Hằng tuần + hằng tháng" },
    { code: "MS-02", name: "Máy sấy công nghiệp 100kg số 2", cat: "MSCN", type: "Máy sấy thùng quay", maker: "Electrolux Professional", model: "TD6-100", year: 2019, commission: "2019-08-20", cost: 390000000, deprMonths: 96, loc: "KV-SAY", dept: "SAY", power: "3 kW + hơi", specs: "Khối lượng sấy: 100 kg/mẻ\nGia nhiệt: hơi bão hòa 6 bar", cycle: "Hằng tuần + hằng tháng" },
    { code: "MS-03", name: "Máy sấy công nghiệp 50kg số 3", cat: "MSCN", type: "Máy sấy thùng quay", maker: "Primus", model: "T50", year: 2022, commission: "2022-06-15", cost: 245000000, deprMonths: 96, loc: "KV-SAY", dept: "SAY", power: "2,2 kW + hơi", specs: "Khối lượng sấy: 50 kg/mẻ", cycle: "Hằng tuần + hằng tháng" },
    { code: "ML-01", name: "Máy là lô 3 mét số 1", cat: "MLL", type: "Máy là lô gia nhiệt hơi", maker: "Kannegiesser", model: "HPM 3000", year: 2019, commission: "2019-09-01", cost: 980000000, deprMonths: 120, loc: "KV-LA", dept: "LAGAP", power: "5,5 kW + hơi", specs: "Chiều dài lô: 3.000 mm\nĐường kính lô: 800 mm\nTốc độ: 2–15 m/phút", cycle: "Hằng tháng" },
    { code: "ML-02", name: "Máy là lô 2,5 mét số 2", cat: "MLL", type: "Máy là lô gia nhiệt hơi", maker: "Girbau", model: "PC-120", year: 2021, commission: "2021-11-20", cost: 720000000, deprMonths: 120, loc: "KV-LA", dept: "LAGAP", power: "4 kW + hơi", specs: "Chiều dài lô: 2.500 mm", cycle: "Hằng tháng" },
    { code: "MGD-01", name: "Máy gấp khăn tự động số 1", cat: "MGD", type: "Máy gấp khăn", maker: "Jensen", model: "Jentowel", year: 2020, commission: "2020-10-01", cost: 560000000, deprMonths: 96, loc: "KV-LA", dept: "LAGAP", power: "2,2 kW", specs: "Công suất gấp: 900 khăn/giờ\nKhí nén: 6 bar", cycle: "Hằng quý" },
    { code: "MGD-02", name: "Máy gấp ga giường số 2", cat: "MGD", type: "Máy gấp ga", maker: "Jensen", model: "Jenfold", year: 2022, commission: "2022-07-01", cost: 640000000, deprMonths: 96, loc: "KV-LA", dept: "LAGAP", power: "3 kW", specs: "Gấp ga khổ đến 3,2 m", cycle: "Hằng quý" },
    { code: "MNK-01", name: "Máy nén khí trục vít 15kW", cat: "MNK", type: "Máy nén khí trục vít", maker: "Atlas Copco", model: "GA15", year: 2019, commission: "2019-08-10", cost: 265000000, deprMonths: 96, loc: "P-KHINEN", dept: "PT", power: "15 kW", specs: "Lưu lượng: 2,5 m³/phút\nÁp suất: 8 bar", cycle: "Hằng tháng + 500 giờ chạy" },
    { code: "NH-01", name: "Nồi hơi đốt dầu DO 2 tấn/giờ", cat: "NH", type: "Nồi hơi ống lửa", maker: "Nồi hơi Việt Nam", model: "LHD-2000", year: 2019, commission: "2019-07-25", cost: 1350000000, deprMonths: 120, loc: "P-LOHOI", dept: "PT", power: "2.000 kg hơi/giờ", specs: "Áp suất làm việc: 8 bar\nNhiên liệu: dầu DO\nKiểm định an toàn: hằng năm", cycle: "Hằng ngày + hằng tháng + kiểm định năm" },
    { code: "XLN-01", name: "Hệ thống xử lý nước cấp – làm mềm", cat: "XLN", type: "Lọc đa tầng + làm mềm", maker: "Lắp đặt trong nước", model: "RO-SOFT 10", year: 2019, commission: "2019-07-20", cost: 310000000, deprMonths: 120, loc: "KV-NUOC", dept: "PT", power: "4 kW", specs: "Công suất: 10 m³/giờ", cycle: "Hằng tháng" },
    { code: "XLNT-01", name: "Hệ thống xử lý nước thải 50 m³/ngày", cat: "XLNT", type: "Sinh học hiếu khí", maker: "Lắp đặt trong nước", model: "WWTP-50", year: 2019, commission: "2019-07-30", cost: 870000000, deprMonths: 120, loc: "KV-NUOCTHAI", dept: "PT", power: "7,5 kW", specs: "Công suất: 50 m³/ngày đêm", cycle: "Hằng tuần" },
  ];
  const asset: Record<string, { id: number; hours: number; cat: string }> = {};
  for (const a of assetDefs) {
    const commission = new Date(a.commission + "T00:00:00Z");
    const days = Math.floor((TODAY.getTime() - commission.getTime()) / 86400000);
    const hours = Math.round(days * HOURS_PER_DAY * 0.82);
    const created = await prisma.asset.create({
      data: {
        code: a.code,
        name: a.name,
        categoryId: cat[a.cat],
        equipmentType: a.type,
        manufacturer: a.maker,
        model: a.model,
        serialNumber: `SN${a.year}${randInt(10000, 99999)}`,
        manufactureYear: a.year,
        commissionDate: commission,
        purchaseDate: addDays(commission, -randInt(10, 40)),
        supplierId: a.cat === "NH" || a.cat.startsWith("XLN") || a.cat === "MNK" ? sup.NCC04 : sup.NCC01,
        originalCost: a.cost,
        depreciationMonths: a.deprMonths,
        locationId: loc[a.loc],
        departmentId: dept[a.dept],
        responsibleUserId: a.dept === "PT" ? user.baotri2 : user.baotri1,
        power: a.power,
        specifications: a.specs,
        maintenanceCycle: a.cycle,
        runningHours: hours,
        operationCycles: Math.round(days * 14 * 0.82),
        status: "ACTIVE",
        createdById: user.admin,
        createdAt: at(dayOnly(HISTORY_START), 9),
      },
    });
    asset[a.code] = { id: created.id, hours, cat: a.cat };
    await prisma.assetStatusHistory.create({
      data: { assetId: created.id, toStatus: "ACTIVE", reason: "Khai báo tài sản", refType: "MANUAL", changedById: user.admin, changedAt: at(dayOnly(HISTORY_START), 9) },
    });
    // Ghi số giờ chạy hằng tháng (12 tháng gần nhất)
    for (let m = 12; m >= 0; m--) {
      const d = addMonths(TODAY, -m);
      await prisma.assetMeterReading.create({
        data: {
          assetId: created.id,
          readingAt: at(d, 7),
          runningHours: Math.max(0, hours - Math.round(m * 30.4 * HOURS_PER_DAY * 0.82)),
          recordedById: user.vanhanh1,
        },
      });
    }
  }

  // ───── Kế hoạch bảo trì + lịch sử thực hiện ─────
  type PlanDef = {
    asset: string; title: string; freq: FrequencyKey; interval: number; tpl: string; minutes: number;
    materials?: [string, number][]; overdue?: boolean; draft?: boolean; shortItems?: number; desc?: string;
  };
  const planDefs: PlanDef[] = [];
  for (const c of ["MG-01", "MG-02", "MG-03", "MG-04", "MG-05"])
    planDefs.push({ asset: c, title: "Bảo trì định kỳ hằng tháng máy giặt", freq: "MONTHLY", interval: 1, tpl: "MGCN", minutes: 120, materials: [["VT-MO-BO", 0.5]], overdue: c === "MG-04" });
  planDefs.push({ asset: "MG-01", title: "Thay vòng bi trục lồng – theo giờ chạy", freq: "RUNNING_HOURS", interval: 2000, tpl: "MGCN", minutes: 240, shortItems: 3, materials: [["VT-VB6310", 2], ["VT-PHOT45", 1]] });
  for (const c of ["MS-01", "MS-02", "MS-03"]) {
    planDefs.push({ asset: c, title: "Vệ sinh lọc xơ vải, kiểm tra nhanh máy sấy", freq: "WEEKLY", interval: 1, tpl: "MSCN", minutes: 30, shortItems: 3 });
    planDefs.push({ asset: c, title: "Bảo trì định kỳ hằng tháng máy sấy", freq: "MONTHLY", interval: 1, tpl: "MSCN", minutes: 150, materials: [["VT-MO-BO", 0.5]] });
  }
  for (const c of ["ML-01", "ML-02"])
    planDefs.push({ asset: c, title: "Bảo trì định kỳ hằng tháng máy là lô", freq: "MONTHLY", interval: 1, tpl: "MLL", minutes: 180, materials: [["VT-MO-BO", 0.5]], overdue: c === "ML-02" });
  for (const c of ["MGD-01", "MGD-02"])
    planDefs.push({ asset: c, title: "Bảo trì định kỳ hằng quý máy gấp", freq: "QUARTERLY", interval: 1, tpl: "MGD", minutes: 180 });
  planDefs.push({ asset: "MNK-01", title: "Bảo trì hằng tháng máy nén khí", freq: "MONTHLY", interval: 1, tpl: "MNK", minutes: 60 });
  planDefs.push({ asset: "MNK-01", title: "Thay lọc gió, châm dầu – theo giờ chạy", freq: "RUNNING_HOURS", interval: 500, tpl: "MNK", minutes: 60, shortItems: 2, materials: [["VT-LOC-GIO-MNK", 1], ["VT-DAU-NEN", 2]] });
  planDefs.push({ asset: "NH-01", title: "Kiểm tra vận hành nồi hơi đầu ca", freq: "DAILY", interval: 1, tpl: "NH", minutes: 20, shortItems: 3 });
  planDefs.push({ asset: "NH-01", title: "Bảo trì hằng tháng nồi hơi", freq: "MONTHLY", interval: 1, tpl: "NH", minutes: 240 });
  planDefs.push({ asset: "NH-01", title: "Kiểm định an toàn nồi hơi (thuê đơn vị kiểm định)", freq: "YEARLY", interval: 1, tpl: "NH", minutes: 480, desc: "Kiểm định kỹ thuật an toàn theo quy định đối với thiết bị áp lực" });
  planDefs.push({ asset: "XLN-01", title: "Bảo trì hằng tháng hệ thống xử lý nước cấp", freq: "MONTHLY", interval: 1, tpl: "XLN", minutes: 90, materials: [["VT-MUOI-HN", 6]] });
  planDefs.push({ asset: "XLNT-01", title: "Bảo trì hằng tuần hệ thống xử lý nước thải", freq: "WEEKLY", interval: 1, tpl: "XLNT", minutes: 60, materials: [["VT-PAC", 15]] });
  planDefs.push({ asset: "MG-05", title: "Vệ sinh tổng thể, kiểm tra cân bằng lồng (đề xuất mới)", freq: "SEMIANNUAL", interval: 1, tpl: "MGCN", minutes: 240, draft: true });

  let planSeq = 0;
  for (const pd of planDefs) {
    planSeq++;
    const a = asset[pd.asset];
    const items = (templateItems[pd.tpl] ?? []).slice(0, pd.shortItems ?? 99);
    const assignee = a.cat === "NH" || a.cat === "MNK" || a.cat.startsWith("XLN") ? user.baotri2 : user.baotri1;
    const isMeter = pd.freq === "RUNNING_HOURS";
    const historyStart = pd.freq === "DAILY" ? addDays(TODAY, -21) : HISTORY_START;
    const startDate = addDays(historyStart, randInt(0, pd.freq === "WEEKLY" || pd.freq === "DAILY" ? 3 : 20));
    const plan = await prisma.maintenancePlan.create({
      data: {
        code: `KH-${String(planSeq).padStart(4, "0")}`,
        assetId: a.id,
        title: pd.title,
        description: pd.desc ?? `Thực hiện theo checklist "${templates[pd.tpl].name}"`,
        frequencyType: pd.freq,
        intervalValue: pd.interval,
        startDate,
        remindDaysBefore: pd.freq === "DAILY" ? 0 : pd.freq === "WEEKLY" ? 1 : 3,
        assigneeId: assignee,
        estimatedMinutes: pd.minutes,
        materialsNote: pd.materials?.map(([c, q]) => `${partList.find((p) => p.code === c)!.name}: ${q}`).join("; ") ?? null,
        estimatedCost: round1000((pd.minutes / 60) * LABOR_RATE + (pd.materials ?? []).reduce((s, [c, q]) => s + part[c].price * q, 0)),
        status: pd.draft ? "DRAFT" : "APPROVED",
        approvedById: pd.draft ? null : user.quanly,
        approvedAt: pd.draft ? null : at(startDate, 10),
        createdById: user.quanly,
        createdAt: at(startDate, 9),
        checklist: {
          create: items.map(([content, standard, req], i) => ({ sortOrder: i + 1, content, standard: standard ?? null, isRequired: req ?? true })),
        },
      },
    });
    if (pd.draft) continue;

    if (isMeter) {
      // Theo giờ chạy: lần gần nhất làm ở mốc (giờ hiện tại − phần dư), lần tới = mốc đó + khoảng
      const lastMeter = Math.floor(a.hours / pd.interval) * pd.interval;
      const done = Math.max(0, Math.round((a.hours - lastMeter) / (HOURS_PER_DAY * 0.82)));
      const lastDate = addDays(TODAY, -done);
      const remaining = lastMeter + pd.interval - a.hours;
      const dueDate = addDays(TODAY, Math.ceil(remaining / (HOURS_PER_DAY * 0.82)));
      if (lastDate >= HISTORY_START) await completeTask(plan.id, a.id, pd, items, lastDate, assignee, lastMeter);
      await prisma.maintenancePlan.update({
        where: { id: plan.id },
        data: { lastDoneAt: lastDate, lastDoneMeter: lastMeter, nextDueDate: dueDate, nextDueMeter: lastMeter + pd.interval },
      });
      await prisma.maintenanceTask.create({
        data: { code: code("BT", dueDate), planId: plan.id, assetId: a.id, dueDate, dueMeter: lastMeter + pd.interval, assigneeId: assignee, createdAt: at(lastDate, 17) },
      });
      continue;
    }

    // Theo lịch: mô phỏng làm đúng/trễ hạn từ đầu kỳ đến nay
    let due = startDate;
    let lastDone: Date | null = null;
    const stopBefore = pd.overdue ? addDays(TODAY, -12) : TODAY;
    while (true) {
      if (due >= stopBefore) break;
      const late = rand() < 0.12 ? randInt(3, 6) : rand() < 0.3 ? 1 : 0;
      const doneDay = addDays(due, late);
      if (doneDay >= TODAY) break;
      const skip = pd.freq === "DAILY" ? false : rand() < 0.03;
      await completeTask(plan.id, a.id, pd, items, doneDay, assignee, null, due, skip);
      lastDone = doneDay;
      due = nextCalendarDue(pd.freq, pd.interval, doneDay);
    }
    await prisma.maintenancePlan.update({ where: { id: plan.id }, data: { lastDoneAt: lastDone, nextDueDate: due } });
    // MS-02: việc hằng tháng đang làm dở → máy đang bảo trì
    const inProgress = pd.asset === "MS-02" && pd.freq === "MONTHLY";
    const task = await prisma.maintenanceTask.create({
      data: {
        code: code("BT", due),
        planId: plan.id,
        assetId: a.id,
        dueDate: inProgress ? TODAY : due,
        assigneeId: assignee,
        status: inProgress ? "IN_PROGRESS" : "PENDING",
        startedAt: inProgress ? at(TODAY, 8) : null,
        createdAt: at(lastDone ?? startDate, 17),
      },
    });
    if (inProgress) {
      await prisma.maintenancePlan.update({ where: { id: plan.id }, data: { nextDueDate: TODAY } });
      await prisma.maintenanceRecord.create({
        data: {
          taskId: task.id,
          assetId: a.id,
          performedById: assignee,
          startedAt: at(TODAY, 8),
          items: {
            create: items.map(([content, standard, req], i) => ({
              sortOrder: i + 1,
              content,
              standard: standard ?? null,
              isRequired: req ?? true,
              result: i < 3 ? "PASS" : "PENDING",
              checkedAt: i < 3 ? at(TODAY, 8, 20 + i * 10) : null,
            })),
          },
        },
      });
      await setStatus("MS-02", "MAINTENANCE", "Bắt đầu bảo trì định kỳ hằng tháng", "MAINTENANCE", task.id, assignee, at(TODAY, 8));
    }
  }

  async function completeTask(
    planId: number, assetId: number, pd: PlanDef, items: Item[], day: Date, performer: number,
    meter: number | null, dueOverride?: Date, skipped = false,
  ) {
    const dueDate = dueOverride ?? day;
    if (skipped) {
      await prisma.maintenanceTask.create({
        data: {
          code: code("BT", dueDate), planId, assetId, dueDate, assigneeId: performer, status: "SKIPPED",
          skipReason: "Máy đang chạy đơn hàng gấp, dời sang kỳ sau (quản lý đồng ý)", completedAt: at(day, 16), createdAt: at(dueDate, 6),
        },
      });
      return;
    }
    const start = at(day, pd.freq === "DAILY" ? 6 : randInt(13, 15), randInt(0, 3) * 15);
    const minutes = Math.round(pd.minutes * (0.8 + rand() * 0.5));
    const finish = new Date(start.getTime() + minutes * 60000);
    const task = await prisma.maintenanceTask.create({
      data: {
        code: code("BT", dueDate), planId, assetId, dueDate, dueMeter: meter, assigneeId: performer, status: "COMPLETED",
        startedAt: start, completedAt: finish, createdAt: at(dueDate, 6),
      },
    });
    const fail = pd.freq !== "DAILY" && rand() < 0.08 ? randInt(0, items.length - 1) : -1;
    let materialCost = 0;
    for (const [c, q] of pd.materials ?? []) materialCost += await consumeMaterial(c, q, finish, assetId, { maintenanceTaskId: task.id, source: "PREVENTIVE" });
    const laborCost = round1000((minutes / 60) * LABOR_RATE);
    const outsource = pd.freq === "YEARLY" ? 8500000 : 0;
    await prisma.maintenanceRecord.create({
      data: {
        taskId: task.id, assetId, performedById: performer, startedAt: start, finishedAt: finish, durationMinutes: minutes,
        result: fail >= 0 ? "NEEDS_REPAIR" : "GOOD",
        summary: fail >= 0 ? `Phát hiện "${items[fail][0]}" không đạt, đã báo xử lý` : "Máy hoạt động bình thường",
        laborCost, materialCost, outsourceCost: outsource, meterHours: meter,
        items: {
          create: items.map(([content, standard, req], i) => ({
            sortOrder: i + 1, content, standard: standard ?? null, isRequired: req ?? true,
            result: i === fail ? "FAIL" : "PASS", note: i === fail ? "Có dấu hiệu mòn, theo dõi" : null, checkedAt: finish,
          })),
        },
      },
    });
    const costRows: Prisma.MaintenanceCostCreateManyInput[] = [
      { assetId, source: "PREVENTIVE", category: "LABOR", amount: laborCost, costDate: day, maintenanceTaskId: task.id, isAuto: true, description: "Nhân công bảo trì định kỳ", createdAt: finish },
    ];
    if (materialCost > 0) costRows.push({ assetId, source: "PREVENTIVE", category: "MATERIAL", amount: materialCost, costDate: day, maintenanceTaskId: task.id, isAuto: true, description: "Vật tư bảo trì định kỳ", createdAt: finish });
    if (outsource > 0) costRows.push({ assetId, source: "PREVENTIVE", category: "OUTSOURCE", amount: outsource, costDate: day, maintenanceTaskId: task.id, isAuto: true, description: "Phí kiểm định thuê ngoài", createdAt: finish });
    await prisma.maintenanceCost.createMany({ data: costRows });
  }

  async function setStatus(assetCode: string, to: "ACTIVE" | "MAINTENANCE" | "BROKEN", reason: string, refType: string, refId: number, by: number, when: Date) {
    const a = asset[assetCode];
    const cur = await prisma.asset.findUniqueOrThrow({ where: { id: a.id } });
    await prisma.asset.update({ where: { id: a.id }, data: { status: to } });
    await prisma.assetStatusHistory.create({ data: { assetId: a.id, fromStatus: cur.status, toStatus: to, reason, refType, refId, changedById: by, changedAt: when } });
  }

  // ───── Phiếu sửa chữa (lịch sử 12 tháng) ─────
  type Fault = { desc: string; cause: string; causeCat: any; solution: string; parts: [string, number][]; hours: [number, number]; outsource?: number };
  const faults: Record<string, Fault[]> = {
    MGCN: [
      { desc: "Máy rung mạnh và kêu to khi vắt", cause: "Vòng bi trục lồng bị mòn", causeCat: "WEAR", solution: "Thay 2 vòng bi trục lồng, thay phớt", parts: [["VT-VB6310", 2], ["VT-PHOT45", 1]], hours: [5, 9] },
      { desc: "Rò nước ở cửa máy trong khi giặt", cause: "Gioăng cửa bị chai, rách", causeCat: "WEAR", solution: "Thay gioăng cửa", parts: [["VT-GIOANG-CUA", 1]], hours: [1, 3] },
      { desc: "Máy không cấp nước, báo lỗi cấp nước", cause: "Van điện từ cấp nước bị cháy cuộn dây", causeCat: "ELECTRICAL", solution: "Thay van điện từ cấp nước", parts: [["VT-VAN-NUOC", 1]], hours: [1, 2] },
      { desc: "Lồng quay yếu, dây curoa trượt, có mùi khét", cause: "Dây curoa giãn, mòn", causeCat: "NO_MAINTENANCE", solution: "Thay bộ dây curoa, căn chỉnh lại độ căng", parts: [["VT-CUROA-B68", 2]], hours: [1, 2] },
      { desc: "Máy nhảy aptomat khi bắt đầu vắt", cause: "Contactor động cơ bị rỗ tiếp điểm", causeCat: "ELECTRICAL", solution: "Thay contactor, siết lại đầu cốt", parts: [["VT-CONTACTOR", 1]], hours: [1, 3] },
      { desc: "Máy dừng giữa chương trình do cho quá tải đồ", cause: "Công nhân cho quá khối lượng giặt", causeCat: "OPERATION", solution: "Khởi động lại, hướng dẫn lại công nhân khối lượng mỗi mẻ", parts: [], hours: [0.5, 1] },
    ],
    MSCN: [
      { desc: "Máy sấy không nóng, đồ ra còn ẩm", cause: "Cảm biến nhiệt độ hỏng", causeCat: "ELECTRICAL", solution: "Thay cảm biến nhiệt PT100", parts: [["VT-CB-NHIET", 1]], hours: [1, 3] },
      { desc: "Quạt gió kêu to, sấy lâu hơn bình thường", cause: "Lưới lọc xơ rách, xơ vải bám vào quạt", causeCat: "NO_MAINTENANCE", solution: "Vệ sinh quạt, thay lưới lọc xơ", parts: [["VT-LUOI-XO", 1]], hours: [2, 4] },
      { desc: "Lồng sấy không quay", cause: "Dây curoa truyền động đứt", causeCat: "WEAR", solution: "Thay dây curoa", parts: [["VT-CUROA-A52", 2]], hours: [1, 2] },
      { desc: "Động cơ quạt bị ngắt liên tục", cause: "Rơ le nhiệt hỏng", causeCat: "ELECTRICAL", solution: "Thay rơ le nhiệt", parts: [["VT-ROLE-NHIET", 1]], hours: [1, 2] },
    ],
    MLL: [
      { desc: "Đồ là ra bị nhăn, vệt không đều", cause: "Nỉ bọc lô bị chai, mòn", causeCat: "WEAR", solution: "Thay nỉ bọc lô", parts: [["VT-NI-LO", 3]], hours: [6, 10] },
      { desc: "Xích truyền động kêu, giật cục", cause: "Thiếu dầu bôi trơn xích", causeCat: "NO_MAINTENANCE", solution: "Vệ sinh, tra dầu, căn chỉnh xích", parts: [["VT-MO-BO", 1]], hours: [1, 2] },
    ],
    MGD: [
      { desc: "Máy gấp lệch, khăn bị kẹt", cause: "Cảm biến quang bám bụi, băng tải lệch", causeCat: "NO_MAINTENANCE", solution: "Vệ sinh cảm biến, căn chỉnh băng tải", parts: [], hours: [1, 2] },
      { desc: "Băng tải rách mép", cause: "Băng tải mòn sau thời gian dài sử dụng", causeCat: "WEAR", solution: "Thay đoạn băng tải", parts: [["VT-BANG-TAI", 2]], hours: [3, 5] },
    ],
    MNK: [
      { desc: "Máy nén khí báo nhiệt độ cao, tự dừng", cause: "Két giải nhiệt bám bụi, lọc gió tắc", causeCat: "NO_MAINTENANCE", solution: "Vệ sinh két giải nhiệt, thay lọc gió", parts: [["VT-LOC-GIO-MNK", 1]], hours: [2, 3] },
    ],
    NH: [
      { desc: "Đầu đốt nồi hơi khó khởi động, tắt lửa", cause: "Béc phun dầu bị bẩn", causeCat: "MATERIAL", solution: "Thuê kỹ thuật hãng vệ sinh, thay béc phun", parts: [], hours: [3, 5], outsource: 3500000 },
    ],
    XLN: [
      { desc: "Nước sau làm mềm có độ cứng cao", cause: "Hoàn nguyên không đủ muối", causeCat: "OPERATION", solution: "Hoàn nguyên lại, hướng dẫn vận hành", parts: [["VT-MUOI-HN", 8]], hours: [2, 4] },
    ],
    XLNT: [
      { desc: "Bơm chìm bể gom không chạy", cause: "Phao điều khiển bị kẹt rác", causeCat: "EXTERNAL", solution: "Vệ sinh phao, lắp thêm lưới chắn rác", parts: [], hours: [1, 3] },
    ],
  };
  // Máy hay hỏng: MG-02, MS-01 nhiều hơn
  const repairPlan: [string, number][] = [
    ["MG-01", 2], ["MG-02", 5], ["MG-03", 2], ["MG-04", 1], ["MG-05", 1],
    ["MS-01", 4], ["MS-02", 2], ["MS-03", 1], ["ML-01", 2], ["ML-02", 1],
    ["MGD-01", 2], ["MGD-02", 1], ["MNK-01", 1], ["NH-01", 1], ["XLN-01", 1], ["XLNT-01", 1],
  ];
  const reporters = [user.vanhanh1, user.vanhanh2];
  const repairDepts: Record<string, string> = { MGCN: "GIAT", MSCN: "SAY", MLL: "LAGAP", MGD: "LAGAP" };
  for (const [ac, count] of repairPlan) {
    const a = asset[ac];
    for (let k = 0; k < count; k++) {
      const f = pick(faults[a.cat]);
      const dayIdx = randInt(5, 360);
      const detected = new Date(at(addDays(TODAY, -dayIdx), randInt(7, 18), randInt(0, 59)).getTime());
      const severity = pick(["MEDIUM", "HIGH", "HIGH", "CRITICAL", "LOW"]) as any;
      const received = new Date(detected.getTime() + randInt(10, 60) * 60000);
      const started = new Date(received.getTime() + randInt(10, 90) * 60000);
      const repairMin = Math.round((f.hours[0] + rand() * (f.hours[1] - f.hours[0])) * 60);
      const finished = new Date(started.getTime() + repairMin * 60000);
      const acceptedAt = new Date(finished.getTime() + randInt(15, 90) * 60000);
      const downtime = Math.round((finished.getTime() - detected.getTime()) / 60000);
      const tech = pick(techs);
      const req = await prisma.repairRequest.create({
        data: {
          code: code("SC", detected), assetId: a.id, detectedAt: detected, reporterId: pick(reporters), departmentId: dept[repairDepts[a.cat] ?? "PT"],
          description: f.desc, severity, priority: severity === "CRITICAL" ? "URGENT" : severity === "HIGH" ? "HIGH" : "NORMAL", machineStopped: severity !== "LOW",
          status: "COMPLETED", receiverId: tech, technicianId: tech, receivedAt: received, createdAt: detected, updatedAt: acceptedAt,
        },
      });
      let materialCost = 0;
      for (const [pc, q] of f.parts) materialCost += await consumeMaterial(pc, q, new Date(started.getTime() + 30 * 60000), a.id, { repairRequestId: req.id, source: "CORRECTIVE" });
      const laborCost = round1000((repairMin / 60) * LABOR_RATE);
      await prisma.repairRecord.create({
        data: {
          repairRequestId: req.id, causeCategory: f.causeCat, cause: f.cause, solution: f.solution, startedAt: started, finishedAt: finished,
          laborCost, materialCost, outsourceCost: f.outsource ?? 0, downtimeMinutes: severity === "LOW" ? 0 : downtime, repairMinutes: repairMin,
          acceptancePassed: true, acceptanceNote: "Máy chạy thử ổn định", acceptedById: user.quanly, acceptedAt,
        },
      });
      const hist: [any, any, Date, number, string?][] = [
        [null, "WAITING_ACCEPT", detected, req.reporterId!, "Báo hỏng"],
        ["WAITING_ACCEPT", "IN_PROGRESS", received, tech, "Tiếp nhận và bắt đầu xử lý"],
        ["IN_PROGRESS", "WAITING_ACCEPTANCE", finished, tech, "Đã sửa xong, chờ nghiệm thu"],
        ["WAITING_ACCEPTANCE", "COMPLETED", acceptedAt, user.quanly, "Nghiệm thu đạt"],
      ];
      await prisma.repairStatusHistory.createMany({
        data: hist.map(([from, to, when, by, note]) => ({ repairRequestId: req.id, fromStatus: from, toStatus: to, changedAt: when, changedById: by, note })),
      });
      if (severity !== "LOW") {
        await prisma.assetStatusHistory.createMany({
          data: [
            { assetId: a.id, fromStatus: "ACTIVE", toStatus: "BROKEN", reason: f.desc, refType: "REPAIR", refId: req.id, changedById: req.reporterId, changedAt: detected },
            { assetId: a.id, fromStatus: "BROKEN", toStatus: "ACTIVE", reason: "Nghiệm thu sửa chữa đạt", refType: "REPAIR", refId: req.id, changedById: user.quanly, changedAt: acceptedAt },
          ],
        });
      }
      const costDate = dayOnly(acceptedAt);
      const rows: Prisma.MaintenanceCostCreateManyInput[] = [
        { assetId: a.id, source: "CORRECTIVE", category: "LABOR", amount: laborCost, costDate, repairRequestId: req.id, isAuto: true, description: `Nhân công sửa chữa ${req.code}`, createdAt: acceptedAt },
      ];
      if (materialCost) rows.push({ assetId: a.id, source: "CORRECTIVE", category: "MATERIAL", amount: materialCost, costDate, repairRequestId: req.id, isAuto: true, description: `Vật tư sửa chữa ${req.code}`, createdAt: acceptedAt });
      if (f.outsource) rows.push({ assetId: a.id, source: "CORRECTIVE", category: "OUTSOURCE", amount: f.outsource, costDate, repairRequestId: req.id, isAuto: true, description: `Thuê ngoài ${req.code}`, createdAt: acceptedAt });
      await prisma.maintenanceCost.createMany({ data: rows });
    }
  }

  // ───── Phiếu sửa chữa đang mở (hiện trạng hôm nay) ─────
  // 1) MG-03: hỏng vòng bi, đang chờ vật tư → máy đang hỏng
  {
    const detected = at(addDays(TODAY, -2), 9, 15);
    const req = await prisma.repairRequest.create({
      data: {
        code: code("SC", detected), assetId: asset["MG-03"].id, detectedAt: detected, reporterId: user.vanhanh1, departmentId: dept.GIAT,
        description: "Máy rung rất mạnh khi vắt, có tiếng kêu lục cục ở phía sau lồng", severity: "HIGH", priority: "HIGH", machineStopped: true,
        status: "WAITING_PARTS", receiverId: user.baotri1, technicianId: user.baotri1, receivedAt: at(addDays(TODAY, -2), 9, 40), createdAt: detected,
      },
    });
    await prisma.repairRecord.create({
      data: { repairRequestId: req.id, causeCategory: "WEAR", cause: "Vòng bi trục lồng vỡ bi, cần thay loại 6312 (kho chưa có)", solution: "Đặt mua vòng bi 6312, thay cả cặp và phớt", startedAt: at(addDays(TODAY, -2), 10) },
    });
    await prisma.repairStatusHistory.createMany({
      data: [
        { repairRequestId: req.id, toStatus: "WAITING_ACCEPT", changedById: user.vanhanh1, changedAt: detected, note: "Báo hỏng" },
        { repairRequestId: req.id, fromStatus: "WAITING_ACCEPT", toStatus: "IN_PROGRESS", changedById: user.baotri1, changedAt: at(addDays(TODAY, -2), 9, 40), note: "Tiếp nhận" },
        { repairRequestId: req.id, fromStatus: "IN_PROGRESS", toStatus: "WAITING_PARTS", changedById: user.baotri1, changedAt: at(addDays(TODAY, -2), 11), note: "Chờ mua vòng bi 6312" },
      ],
    });
    await setStatus("MG-03", "BROKEN", "Máy rung mạnh khi vắt", "REPAIR", req.id, user.vanhanh1, detected);
  }
  // 2) MS-03: đã sửa xong, chờ quản lý nghiệm thu
  {
    const detected = at(addDays(TODAY, -1), 14, 5);
    const req = await prisma.repairRequest.create({
      data: {
        code: code("SC", detected), assetId: asset["MS-03"].id, detectedAt: detected, reporterId: user.vanhanh1, departmentId: dept.SAY,
        description: "Máy sấy không nóng, đồ ra còn ẩm", severity: "HIGH", priority: "HIGH", machineStopped: true,
        status: "WAITING_ACCEPTANCE", receiverId: user.baotri2, technicianId: user.baotri2, receivedAt: at(addDays(TODAY, -1), 14, 30), createdAt: detected,
      },
    });
    const mat = await consumeMaterial("VT-CB-NHIET", 1, at(addDays(TODAY, -1), 15, 30), asset["MS-03"].id, { repairRequestId: req.id, source: "CORRECTIVE" });
    await prisma.repairRecord.create({
      data: {
        repairRequestId: req.id, causeCategory: "ELECTRICAL", cause: "Cảm biến nhiệt độ hỏng, báo sai nhiệt", solution: "Thay cảm biến nhiệt PT100, chạy thử 1 mẻ",
        startedAt: at(addDays(TODAY, -1), 15), finishedAt: at(addDays(TODAY, -1), 16, 40), repairMinutes: 100, laborCost: 100000, materialCost: mat,
      },
    });
    await prisma.repairStatusHistory.createMany({
      data: [
        { repairRequestId: req.id, toStatus: "WAITING_ACCEPT", changedById: user.vanhanh1, changedAt: detected, note: "Báo hỏng" },
        { repairRequestId: req.id, fromStatus: "WAITING_ACCEPT", toStatus: "IN_PROGRESS", changedById: user.baotri2, changedAt: at(addDays(TODAY, -1), 14, 30) },
        { repairRequestId: req.id, fromStatus: "IN_PROGRESS", toStatus: "WAITING_ACCEPTANCE", changedById: user.baotri2, changedAt: at(addDays(TODAY, -1), 16, 40), note: "Đã thay cảm biến, chờ nghiệm thu" },
      ],
    });
    await setStatus("MS-03", "BROKEN", "Máy sấy không nóng", "REPAIR", req.id, user.vanhanh1, detected);
  }
  // 3) ML-02: vừa báo, chờ tiếp nhận (máy vẫn chạy)
  {
    const detected = at(TODAY, 7, 50);
    const req = await prisma.repairRequest.create({
      data: {
        code: code("SC", detected), assetId: asset["ML-02"].id, detectedAt: detected, reporterId: user.vanhanh2, departmentId: dept.LAGAP,
        description: "Lô là có tiếng kêu rít ở đầu trái, máy vẫn chạy được", severity: "LOW", priority: "NORMAL", machineStopped: false,
        status: "WAITING_ACCEPT", createdAt: detected,
      },
    });
    await prisma.repairStatusHistory.create({ data: { repairRequestId: req.id, toStatus: "WAITING_ACCEPT", changedById: user.vanhanh2, changedAt: detected, note: "Báo hỏng" } });
  }
  // 4) Một phiếu đã hủy (báo nhầm)
  {
    const detected = at(addDays(TODAY, -20), 10, 0);
    const req = await prisma.repairRequest.create({
      data: {
        code: code("SC", detected), assetId: asset["MG-05"].id, detectedAt: detected, reporterId: user.vanhanh1, departmentId: dept.GIAT,
        description: "Máy báo lỗi cửa không đóng", severity: "LOW", priority: "NORMAL", machineStopped: false, status: "CANCELLED",
        cancelReason: "Cửa chưa đóng chặt, công nhân thao tác lại thì máy chạy bình thường", createdAt: detected,
      },
    });
    await prisma.repairStatusHistory.createMany({
      data: [
        { repairRequestId: req.id, toStatus: "WAITING_ACCEPT", changedById: user.vanhanh1, changedAt: detected, note: "Báo hỏng" },
        { repairRequestId: req.id, fromStatus: "WAITING_ACCEPT", toStatus: "CANCELLED", changedById: user.baotri1, changedAt: at(addDays(TODAY, -20), 10, 30), note: "Báo nhầm" },
      ],
    });
  }

  // Một số vật tư xuống dưới mức tối thiểu để thấy cảnh báo
  for (const pc of ["VT-GIOANG-CUA", "VT-CB-NHIET", "VT-ROLE-NHIET"]) {
    const p = part[pc];
    const meta = partList.find((x) => x.code === pc)!;
    const target = Math.max(0, meta.min - 1);
    if (p.qty > target) {
      const before = p.qty;
      p.qty = target;
      await prisma.inventoryTransaction.create({
        data: {
          code: code("DC", TODAY), sparePartId: p.id, type: "ADJUST", quantity: target - before, unitPrice: p.price, totalAmount: 0,
          balanceBefore: before, balanceAfter: target, note: "Kiểm kê cuối tháng – điều chỉnh theo thực tế", performedById: user.quanly, createdAt: at(addDays(TODAY, -3), 16),
        },
      });
    }
  }
  for (const [, p] of Object.entries(part)) await prisma.sparePart.update({ where: { id: p.id }, data: { quantityOnHand: p.qty } });

  // Vật tư dùng cho thiết bị nào
  const usage: [string, string[]][] = [
    ["VT-VB6310", ["MG-01", "MG-02"]], ["VT-VB6206", ["MG-03", "MG-04", "MG-05"]], ["VT-CUROA-B68", ["MG-01", "MG-02", "MG-03", "MG-04"]],
    ["VT-CUROA-A52", ["MS-01", "MS-02", "MS-03"]], ["VT-PHOT45", ["MG-01", "MG-02", "MG-03"]], ["VT-GIOANG-CUA", ["MG-01", "MG-02"]],
    ["VT-VAN-NUOC", ["MG-01", "MG-02", "MG-03", "MG-04", "MG-05"]], ["VT-CB-NHIET", ["MS-01", "MS-02", "MS-03"]], ["VT-LUOI-XO", ["MS-01", "MS-02", "MS-03"]],
    ["VT-NI-LO", ["ML-01", "ML-02"]], ["VT-LOC-GIO-MNK", ["MNK-01"]], ["VT-DAU-NEN", ["MNK-01"]], ["VT-MUOI-HN", ["XLN-01"]], ["VT-PAC", ["XLNT-01"]],
    ["VT-BANG-TAI", ["MGD-01", "MGD-02"]],
  ];
  for (const [pc, acs] of usage)
    await prisma.sparePartAsset.createMany({ data: acs.map((ac) => ({ sparePartId: part[pc].id, assetId: asset[ac].id })) });

  // Chi phí khác: thay thế thiết bị
  await prisma.maintenanceCost.create({
    data: {
      assetId: asset["MNK-01"].id, source: "OTHER", category: "REPLACEMENT", amount: 12500000, costDate: addMonths(TODAY, -4),
      description: "Thay bình tích áp 500 lít cho máy nén khí", createdById: user.quanly,
    },
  });

  // Ngân sách bảo trì năm hiện tại và năm trước
  for (const y of [TODAY.getUTCFullYear() - 1, TODAY.getUTCFullYear()]) {
    await prisma.budget.create({ data: { year: y, month: null, categoryId: null, amount: 110000000, note: "Ngân sách bảo trì – sửa chữa cả năm" } });
    for (let m = 1; m <= 12; m++) await prisma.budget.create({ data: { year: y, month: m, categoryId: null, amount: 9000000 } });
  }

  // Đồng bộ bộ đếm mã để mã sinh sau này không trùng
  for (const [k, v] of Object.entries(seq))
    await prisma.codeSequence.upsert({ where: { key: k }, update: { lastValue: v }, create: { key: k, lastValue: v } });
  await prisma.codeSequence.create({ data: { key: "KH", lastValue: planSeq } });

  await finish();
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
