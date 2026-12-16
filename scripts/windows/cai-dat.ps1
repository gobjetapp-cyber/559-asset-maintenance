# Cài phần mềm 559 Bảo trì lên máy Windows của xưởng (chạy 1 lần).
# Chạy bằng cách bấm đúp file may-xuong\1-CAI-DAT.bat. Chạy lại nhiều lần không sao: bước nào xong rồi sẽ bỏ qua.
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$root = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
Set-Location $root
. (Join-Path $PSScriptRoot "chung.ps1")

function Buoc($n, $text) { Write-Host ""; Write-Host "[$n] $text" -ForegroundColor Cyan }
function Hoi($text, $macDinh = "C") {
  $a = Read-Host "$text (C = có, K = không, Enter = $macDinh)"
  if (-not $a) { $a = $macDinh }
  return $a.Trim().ToUpper().StartsWith("C")
}
function Chay($exe, [string[]]$argv) {
  & $exe @argv
  if ($LASTEXITCODE -ne 0) { throw "Lệnh '$exe $($argv -join ' ')' bị lỗi (mã $LASTEXITCODE)" }
}

try {
  Write-Host "=== CÀI PHẦN MỀM 559 BẢO TRÌ – MÁY XƯỞNG ===" -ForegroundColor Green
  Write-Host "Thư mục phần mềm: $root"

  # 1. Kiểm tra cấu hình máy
  Buoc 1 "Kiểm tra cấu hình máy"
  $ramGB = [math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1GB, 1)
  $drive = (Get-Item $root).PSDrive
  $freeGB = [math]::Round($drive.Free / 1GB, 1)
  $ssd = $false
  try { $ssd = @(Get-PhysicalDisk | Where-Object MediaType -eq "SSD").Count -gt 0 } catch {}
  Write-Host ("  RAM: {0} GB  (cần tối thiểu 4 GB, nên có 8 GB)" -f $ramGB)
  Write-Host ("  Ổ {0}: còn trống {1} GB  (cần tối thiểu 10 GB)" -f $drive.Name, $freeGB)
  Write-Host ("  Ổ SSD: {0}" -f $(if ($ssd) { "có" } else { "không thấy (máy vẫn chạy được, nhưng chậm hơn)" }))
  if ($ramGB -lt 3.5) { Write-Warning "Máy dưới 4 GB RAM: phần mềm có thể chậm khi nhiều người dùng cùng lúc." }
  if ($freeGB -lt 10) { throw "Ổ đĩa còn dưới 10 GB trống. Hãy dọn bớt rồi chạy lại." }

  # 2. Node.js
  Buoc 2 "Kiểm tra Node.js (nền chạy phần mềm)"
  $nodeOk = $false
  try { $v = (& node -v) 2>$null; if ($v -match "^v(\d+)\.(\d+)") { $nodeOk = [int]$Matches[1] -ge 22 -or ([int]$Matches[1] -eq 20 -and [int]$Matches[2] -ge 9) } } catch {}
  if (-not $nodeOk) {
    Write-Host "  Máy chưa có Node.js bản phù hợp."
    if (-not (Hoi "  Cài Node.js bản ổn định (LTS) bằng winget của Windows?")) { throw "Cần Node.js 22 trở lên. Tải tại nodejs.org rồi chạy lại." }
    Chay "winget" @("install", "--id", "OpenJS.NodeJS.LTS", "-e", "--accept-source-agreements", "--accept-package-agreements")
    $env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User")
  }
  Write-Host "  Node.js $(& node -v)"

  # 3. File cấu hình .env (mật khẩu cơ sở dữ liệu ngẫu nhiên, chỉ nằm trên máy này)
  Buoc 3 "Tạo cấu hình"
  $envFile = Join-Path $root ".env"
  if (Test-Path $envFile) {
    Write-Host "  Đã có file .env – giữ nguyên."
  } else {
    $pw = -join ((48..57) + (65..90) + (97..122) | Get-Random -Count 24 | ForEach-Object { [char]$_ })
    @(
      "# Cấu hình máy xưởng – KHÔNG chia sẻ file này",
      "DATABASE_URL=postgresql://app559:$pw@127.0.0.1:5433/asset559",
      "PORT=3000",
      "UPLOAD_DIR=$root\uploads",
      "COOKIE_SECURE=false"
    ) | Set-Content -Path $envFile -Encoding UTF8
    Write-Host "  Đã tạo .env (cổng 3000)."
  }
  $port = Get-Port $root

  # 4. Thư viện
  Buoc 4 "Tải thư viện phần mềm (lần đầu mất vài phút)"
  if (Test-Path (Join-Path $root "node_modules\@embedded-postgres")) {
    # Cài lại: dừng phần mềm và cơ sở dữ liệu trước, vì Windows khóa file đang chạy
    Stop-App $root
    & node scripts/db.mjs stop
  }
  Chay "npm.cmd" @("ci", "--include=dev", "--no-audit", "--no-fund")

  # 5. Cơ sở dữ liệu
  Buoc 5 "Tạo cơ sở dữ liệu"
  Chay "node" @("scripts/db.mjs", "init")
  Chay "npx.cmd" @("prisma", "migrate", "deploy")
  $sach = Hoi "  Bắt đầu SẠCH, không có máy mẫu và lịch sử giả? (chọn K nếu muốn có dữ liệu mẫu để tập dùng)"
  $env:SEED_SAMPLE = $(if ($sach) { "0" } else { "1" })
  Chay "npx.cmd" @("prisma", "db", "seed")
  Remove-Item Env:SEED_SAMPLE

  # 6. Đóng gói phần mềm
  Buoc 6 "Đóng gói phần mềm (1–3 phút)"
  Chay "npx.cmd" @("next", "build")

  # 7. Tự chạy khi bật máy
  Buoc 7 "Cài tự chạy khi bật máy"
  $startup = [Environment]::GetFolderPath("Startup")
  $ws = New-Object -ComObject WScript.Shell
  $lnk = $ws.CreateShortcut((Join-Path $startup "559 Bao tri.lnk"))
  $lnk.TargetPath = "powershell.exe"
  $lnk.Arguments = "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$root\scripts\windows\chay.ps1`""
  $lnk.WorkingDirectory = $root
  $lnk.WindowStyle = 7
  $lnk.Save()
  $desk = [Environment]::GetFolderPath("Desktop")
  Set-Content -Path (Join-Path $desk "559 Bao tri.url") -Value "[InternetShortcut]`r`nURL=http://localhost:$port/" -Encoding ASCII
  Write-Host "  Phần mềm sẽ tự chạy mỗi khi đăng nhập Windows. Đã tạo biểu tượng '559 Bao tri' ngoài màn hình."

  # 8. Mở cổng cho điện thoại, máy khác trong xưởng
  Buoc 8 "Cho phép điện thoại và máy khác trong xưởng truy cập (Windows sẽ hỏi quyền quản trị)"
  try {
    $cmd = "if (-not (Get-NetFirewallRule -DisplayName '559 Bao tri' -ErrorAction SilentlyContinue)) { New-NetFirewallRule -DisplayName '559 Bao tri' -Direction Inbound -Protocol TCP -LocalPort $port -Action Allow -Profile Private,Domain | Out-Null }"
    Start-Process powershell -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList "-NoProfile", "-Command", $cmd
    Write-Host "  Đã mở cổng $port trong mạng nội bộ."
  } catch {
    Write-Warning "Chưa mở được cổng $port. Điện thoại sẽ chưa vào được – chạy lại bước cài và bấm Yes khi Windows hỏi."
  }

  # 9. Không cho máy ngủ khi cắm điện
  Buoc 9 "Giữ máy luôn thức"
  if (Hoi "  Tắt chế độ ngủ của máy khi đang cắm điện (để phần mềm luôn chạy)?") {
    & powercfg /change standby-timeout-ac 0
    & powercfg /change hibernate-timeout-ac 0
    Write-Host "  Đã tắt chế độ ngủ khi cắm điện."
  }

  # 10. Chạy ngay
  Buoc 10 "Khởi động phần mềm"
  Start-Process powershell -WindowStyle Hidden -ArgumentList "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "`"$root\scripts\windows\chay.ps1`""
  $ok = $false
  for ($i = 0; $i -lt 60 -and -not $ok; $i++) {
    Start-Sleep 2
    try { $ok = (Invoke-WebRequest "http://localhost:$port/login" -UseBasicParsing -TimeoutSec 5).StatusCode -eq 200 } catch {}
  }
  if (-not $ok) { throw "Phần mềm chưa chạy lên. Xem file nhật ký trong thư mục logs." }

  Write-Host ""
  Write-Host "=== CÀI XONG ===" -ForegroundColor Green
  Write-Host "Trên máy này mở:   http://localhost:$port"
  Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    Where-Object { $_.IPAddress -notlike "127.*" -and $_.IPAddress -notlike "169.254.*" } |
    ForEach-Object { Write-Host "Điện thoại, máy khác trong xưởng mở:   http://$($_.IPAddress):$port" }
  Write-Host "Mật khẩu ban đầu của tài khoản admin nằm trong file: $root\MAT_KHAU_BAN_DAU.txt"
  Write-Host "Việc tiếp theo: đăng nhập, vào Cài đặt – sao lưu để chọn thư mục Google Drive."
  Start-Process "http://localhost:$port/"
} catch {
  Write-Host ""
  Write-Host "LỖI: $($_.Exception.Message)" -ForegroundColor Red
  Write-Host "Chụp màn hình này gửi lại để được hỗ trợ."
}
Read-Host "Bấm Enter để đóng cửa sổ"
