# Hướng dẫn cài phần mềm 559 Bảo trì lên máy xưởng

Phần mềm chạy trên **một máy tính Windows để luôn bật** trong xưởng. Điện thoại và máy tính khác trong cùng mạng wifi/mạng dây của xưởng mở phần mềm bằng trình duyệt. Dữ liệu nằm trên máy xưởng và được **tự sao lưu mỗi đêm** vào Google Drive.

## 1. Máy xưởng cần gì

| | Tối thiểu | Nên có |
|---|---|---|
| Hệ điều hành | Windows 10 hoặc 11 (64-bit) | Windows 11 |
| Bộ nhớ RAM | 4 GB | 8 GB |
| Ổ đĩa | còn trống 10 GB | ổ SSD |
| Mạng | nối cùng mạng với điện thoại của anh em | mạng dây |
| Điện | | có bộ lưu điện (UPS) |

Thử với 30 người dùng cùng lúc: 95% lượt mở trang dưới 0,03 giây, không lỗi.

## 2. Cài lần đầu (khoảng 15 phút)

1. Chép cả thư mục phần mềm vào máy xưởng, ví dụ `C:\559-bao-tri`. Không đặt trong thư mục của dự án khác.
2. Mở thư mục `may-xuong`, **bấm đúp `1-CAI-DAT.bat`**.
3. Cửa sổ cài sẽ tự làm từng bước. Khi được hỏi:
   - *Cài Node.js?* → bấm **C** rồi Enter (nếu máy chưa có).
   - *Bắt đầu SẠCH?* → bấm **C** để chỉ dùng dữ liệu thật; bấm **K** nếu muốn có máy mẫu để tập dùng.
   - Windows hỏi quyền quản trị (để điện thoại vào được) → bấm **Yes**.
   - *Tắt chế độ ngủ?* → bấm **C**.
4. Cài xong, cửa sổ hiện:
   - địa chỉ mở trên máy xưởng: `http://localhost:3000`
   - địa chỉ cho điện thoại, ví dụ `http://192.168.1.20:3000`
   - nơi để file mật khẩu ban đầu `MAT_KHAU_BAN_DAU.txt`
5. Đăng nhập bằng tài khoản **admin**, đổi mật khẩu ngay, rồi xóa file `MAT_KHAU_BAN_DAU.txt`.

Từ đó, mỗi lần bật máy và đăng nhập Windows, phần mềm tự chạy (chạy ẩn, không có cửa sổ). Ngoài màn hình có biểu tượng **559 Bao tri** để mở nhanh.

## 3. Cài sao lưu tự động lên Google Drive

1. Trên máy xưởng, cài **Google Drive cho máy tính** (Google Drive for desktop) và đăng nhập tài khoản Google của công ty dùng để giữ bản sao lưu.
2. Trong Drive tạo thư mục, ví dụ `559-sao-luu`. Trên máy, thư mục này thường là `G:\My Drive\559-sao-luu`.
3. Vào phần mềm → **Cài đặt – sao lưu** → thẻ *Thông số chung*:
   - *Thư mục sao lưu*: dán đường dẫn ở bước 2.
   - *Giờ sao lưu*: mặc định 2 giờ sáng.
   - *Giữ bản sao lưu*: mặc định 30 ngày.
4. Sang thẻ **Sao lưu – phục hồi**, bấm **Sao lưu ngay** một lần để thử. Vài phút sau trên Google Drive sẽ thấy file mới.

Nếu đêm đó máy tắt, lần bật máy kế tiếp phần mềm tự sao lưu bù. Trang Cài đặt báo đỏ nếu quá 30 giờ chưa có bản sao lưu nào.

## 4. Chuyển dữ liệu từ máy đang dùng sang máy xưởng (làm 1 lần)

Chọn **một** trong hai cách:

**Cách A – Bắt đầu sạch (nên dùng).** Cài máy xưởng với lựa chọn *Bắt đầu SẠCH*, rồi nhập lại dữ liệu thật bằng các trang nhập Excel có sẵn: nhân sự (Người dùng), tài sản cố định (Tài sản – thiết bị), công cụ dụng cụ (Công cụ dụng cụ → Nhập). Cách này không mang theo máy mẫu và lịch sử giả. Riêng file kiểm kê TSCĐ – CCDC có thể **kéo thả vào `NHAP-DANH-MUC.bat`**: tệp này tự sao lưu trước, cho xem trước số tài sản và công cụ sẽ thêm, bấm C mới ghi. Nhập lại lần nữa chỉ cập nhật, không tạo trùng.

**Cách B – Chép nguyên dữ liệu.**
1. Trên máy đang dùng: vào **Cài đặt – sao lưu**, đặt *Thư mục sao lưu* là thư mục Google Drive chung ở mục 3, bấm **Sao lưu ngay**.
2. Đợi Google Drive tải xong lên (biểu tượng Drive hết xoay).
3. Trên máy xưởng (đã cài xong, cùng thư mục Drive đó): vào **Sao lưu – phục hồi**, chọn bản vừa sao lưu, bấm **Phục hồi**, gõ `PHUC HOI` để xác nhận. Ảnh đính kèm được chép theo.
4. Sau khi chuyển, **ngừng dùng phần mềm trên máy cũ** để mọi người chỉ nhập vào một nơi.

Lưu ý: hai máy phải cùng một bản phần mềm. Nếu báo lệch phiên bản, chạy `2-CAP-NHAT.bat` trên máy cũ hơn rồi làm lại.

## 5. Để phần mềm tự chạy lại sau khi cúp điện

- Vào BIOS của máy bật chế độ *tự bật khi có điện lại* (thường tên *Restore on AC Power Loss* → *Power On*). Nếu không chắc, nhờ người kỹ thuật máy tính.
- Cho Windows **tự đăng nhập** (không hỏi mật khẩu khi khởi động) để phần mềm tự chạy. Phần mềm chỉ chạy sau khi Windows đã đăng nhập.
- Dữ liệu đã lưu không mất khi cúp điện đột ngột: mỗi lần bấm Lưu, dữ liệu được ghi chắc xuống ổ đĩa. Có UPS thì càng an toàn.

## 6. Dùng trên điện thoại

- Điện thoại phải vào **cùng mạng wifi của xưởng**.
- Mở trình duyệt, gõ địa chỉ dạng `http://192.168.x.x:3000` (cửa sổ cài đã hiện địa chỉ đúng).
- Thêm vào màn hình chính để mở nhanh như một ứng dụng.
- Nên đặt **địa chỉ IP cố định** cho máy xưởng trong cài đặt bộ phát wifi, để địa chỉ không đổi.

## 7. Các file trong thư mục `may-xuong`

| File | Dùng khi |
|---|---|
| `1-CAI-DAT.bat` | Cài lần đầu. Chạy lại nhiều lần không sao. |
| `2-CAP-NHAT.bat` | Cập nhật bản mới. Tự sao lưu dữ liệu trước khi cập nhật. |
| `CHAY-PHAN-MEM.bat` | Bật lại phần mềm nếu đang tắt. |
| `DUNG-PHAN-MEM.bat` | Tắt phần mềm (trước khi bảo dưỡng máy). |
| `SAO-LUU-NGAY.bat` | Sao lưu ngay, không cần mở phần mềm. |
| `NHAP-DANH-MUC.bat` | Kéo thả file Excel kiểm kê TSCĐ – CCDC vào để nhập (tự sao lưu trước). |
| `XOA-DU-LIEU-MAU.bat` | Xóa máy mẫu, phiếu mẫu, vật tư mẫu và tài khoản mẫu, giữ dữ liệu thật (tự sao lưu trước). |
| `XOA-PHIEU-SUA-CHUA.bat` | **Chỉ Admin.** Xóa hẳn phiếu sửa chữa nhập nhầm / phiếu thử, ví dụ `XOA-PHIEU-SUA-CHUA.bat SC-2612-0001`. Liệt kê trước, hỏi lại, tự sao lưu rồi mới xóa; vật tư đã xuất được trả lại kho. Trong phần mềm, Admin cũng có nút **Xóa phiếu** ở trang chi tiết phiếu (phải gõ đúng mã phiếu). |
| `CAI-MAIL.bat` | Cài Gmail để phần mềm gửi mail thông báo (phiếu sửa chữa gửi ngay, mail tổng hợp lịch bảo trì mỗi sáng 7 giờ). Cần mật khẩu ứng dụng 16 ký tự của Google. Người nhận phải có email trong Người dùng – phân quyền; bật/tắt và đổi giờ trong Cài đặt. |

## 8. Khi có sự cố

- **Điện thoại không vào được**: kiểm tra điện thoại cùng mạng wifi; trên máy xưởng mở `http://localhost:3000` xem có chạy không; nếu không, bấm `CHAY-PHAN-MEM.bat`.
- **Máy xưởng hỏng**: cài phần mềm lên máy khác theo mục 2, chọn cùng thư mục Google Drive ở mục 3, rồi **Phục hồi** bản sao lưu mới nhất.
- Nhật ký chạy phần mềm nằm trong thư mục `logs` (giữ 14 ngày). Chụp màn hình lỗi và gửi kèm thư mục này khi cần hỗ trợ.

## Giữ an toàn dữ liệu

- File `.env`, `MAT_KHAU_BAN_DAU.txt`, thư mục `.pgdata`, `uploads`, `backups` chứa dữ liệu và mật khẩu: **không gửi ra ngoài, không đưa lên GitHub**.
- Thư mục sao lưu trên Google Drive chỉ chia sẻ cho người có trách nhiệm.
