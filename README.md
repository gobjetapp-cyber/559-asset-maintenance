# 559 ASSET & MAINTENANCE MANAGEMENT

Phần mềm quản lý tài sản, thiết bị và bảo trì cho xưởng giặt công nghiệp 559. Giao diện tiếng Việt, dùng được trên máy tính và điện thoại trong mạng nội bộ của xưởng.

## Chức năng

| Nhóm | Nội dung |
|---|---|
| Tài sản – thiết bị | Hồ sơ máy, mã QR, tem dán, lý lịch máy, nhập tài sản cố định từ Excel |
| Công cụ dụng cụ | Danh sách riêng, nhập từ biên bản kiểm kê và danh sách hư hỏng |
| Báo hỏng – sửa chữa | Báo hỏng bằng điện thoại (kèm ảnh), phiếu sửa chữa, nghiệm thu |
| Kế hoạch – việc bảo trì | Kế hoạch định kỳ, tự sinh việc, lịch bảo trì, checklist |
| Vật tư – linh kiện | Tồn kho, nhập xuất, cảnh báo tồn thấp |
| Chi phí – ngân sách | Chi phí theo máy/bộ phận, ngân sách năm |
| Báo cáo – KPI | MTBF, MTTR, tỷ lệ hoàn thành, xuất Excel/PDF |
| Hệ thống | Người dùng 4 vai trò, nhật ký thao tác, cài đặt, sao lưu tự động hằng đêm và phục hồi |

Vai trò: Quản trị, Quản lý, Kỹ thuật, Người báo hỏng.

## Cài lên máy xưởng

Xem **[may-xuong/HUONG-DAN.md](may-xuong/HUONG-DAN.md)**. Tóm tắt: chép thư mục phần mềm vào máy Windows của xưởng, bấm đúp `may-xuong\1-CAI-DAT.bat`, làm theo hướng dẫn trên màn hình.

## Dành cho người phát triển

- Nền tảng: Next.js, Prisma, PostgreSQL (chạy kèm dự án qua `scripts/db.mjs`, không cần cài riêng).
- Chạy thử: tạo `.env` (xem `scripts/windows/cai-dat.ps1` bước 3), rồi `node scripts/db.mjs init`, `npx prisma migrate deploy`, `npx prisma db seed`, `npm run dev`.
- `SEED_SAMPLE=0` khi seed để không tạo dữ liệu mẫu. `STAFF_FILE` trỏ tới file nhân sự để nạp sẵn người dùng.
- Kiểm tra: `npx tsc --noEmit`, `npx vitest run`, `npx eslint .`.
- Thử tải: `node scripts/thu-tai.mjs <địa chỉ> <tài khoản> <mật khẩu> [số người] [số giây]`.
- Sao lưu bằng lệnh: `npx tsx --conditions=react-server scripts/sao-luu.ts` (thêm `phuc-hoi <file>` để phục hồi).

## Không đưa lên GitHub

`.env`, `MAT_KHAU_BAN_DAU.txt`, `.pgdata/`, `uploads/`, `backups/`, `logs/` và mọi file dữ liệu thật (danh sách nhân sự, tài sản, công cụ dụng cụ).
