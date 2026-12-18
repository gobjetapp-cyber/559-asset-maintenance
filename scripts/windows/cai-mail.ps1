# Cài tài khoản Gmail để phần mềm 559 gửi mail thông báo.
# Cần "mật khẩu ứng dụng" 16 ký tự của Google (KHÔNG phải mật khẩu Gmail thường):
#   myaccount.google.com → Bảo mật → Xác minh 2 bước (phải bật) → Mật khẩu ứng dụng → đặt tên "559" → Tạo.
# Thông tin ghi vào file .env trên máy này (không đưa lên GitHub). Không cần khởi động lại phần mềm.
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$root = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
Set-Location $root
$envFile = Join-Path $root ".env"
if (-not (Test-Path $envFile)) { Write-Host "Không thấy file .env – phần mềm chưa được cài trên máy này." -ForegroundColor Red; Read-Host "Bấm Enter để đóng"; exit 1 }

Write-Host "=== CÀI MAIL GỬI THÔNG BÁO ===" -ForegroundColor Green
Write-Host "Cần mật khẩu ứng dụng của Google (16 ký tự). Cách lấy:"
Write-Host "  myaccount.google.com > Bảo mật > Xác minh 2 bước (bật) > Mật khẩu ứng dụng > đặt tên 559 > Tạo"
Write-Host ""
$user = (Read-Host "Địa chỉ Gmail dùng để gửi").Trim()
if ($user -notmatch "^[^@\s]+@[^@\s]+\.[^@\s]+$") { Write-Host "Địa chỉ mail không hợp lệ." -ForegroundColor Red; Read-Host "Bấm Enter để đóng"; exit 1 }
$sec = Read-Host "Mật khẩu ứng dụng (gõ hoặc dán, không hiện chữ)" -AsSecureString
$pass = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)) -replace "\s", ""
if ($pass.Length -lt 8) { Write-Host "Mật khẩu ứng dụng quá ngắn." -ForegroundColor Red; Read-Host "Bấm Enter để đóng"; exit 1 }

# Ghi vào .env: thay dòng cũ nếu có, giữ nguyên các dòng khác
$lines = @(Get-Content $envFile -Encoding UTF8 | Where-Object { $_ -notmatch "^\s*(SMTP_USER|SMTP_PASS)\s*=" })
$lines += "SMTP_USER=$user"
$lines += "SMTP_PASS=$pass"
[IO.File]::WriteAllLines($envFile, $lines, (New-Object Text.UTF8Encoding $false))
$pass = $null
Write-Host "Đã lưu tài khoản gửi mail." -ForegroundColor Green

$to = (Read-Host "Gửi mail thử tới địa chỉ nào? (Enter = gửi cho chính $user)").Trim()
if (-not $to) { $to = $user }
& npx.cmd tsx --conditions=react-server scripts/thu-mail.ts $to
Write-Host ""
Write-Host "Nhớ điền email cho từng tài khoản cần nhận thông báo (Người dùng – phân quyền)."
Read-Host "Bấm Enter để đóng cửa sổ"
