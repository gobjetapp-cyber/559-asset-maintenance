# Chạy phần mềm 559 Bảo trì (tự chạy khi đăng nhập Windows, chạy ẩn).
# Nếu phần mềm bị tắt bất ngờ, tự khởi động lại sau 10 giây.
$ErrorActionPreference = "Continue"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
Set-Location $root
. (Join-Path $PSScriptRoot "chung.ps1")
$port = Get-Port $root
$logs = Join-Path $root "logs"
New-Item -ItemType Directory -Force -Path $logs | Out-Null
# Chỉ giữ nhật ký 14 ngày gần nhất
Get-ChildItem $logs -Filter "*.log" | Where-Object LastWriteTime -lt (Get-Date).AddDays(-14) | Remove-Item -Force -ErrorAction SilentlyContinue

if (Test-AppUp $port) { exit 0 } # đang chạy rồi
Set-Content (Join-Path $logs "chay.pid") $PID

while ($true) {
  $day = Get-Date -Format "yyyyMMdd"
  $log = Join-Path $logs "phan-mem-$day.log"
  Add-Content $log "$(Get-Date -Format s) Khởi động cơ sở dữ liệu"
  & node scripts/db.mjs start *>> $log
  Add-Content $log "$(Get-Date -Format s) Khởi động phần mềm ở cổng $port"
  $p = Start-Process node -ArgumentList "node_modules\next\dist\bin\next", "start", "-H", "0.0.0.0", "-p", "$port" `
    -WorkingDirectory $root -NoNewWindow -PassThru `
    -RedirectStandardOutput (Join-Path $logs "web-$day.log") -RedirectStandardError (Join-Path $logs "web-loi-$day.log")
  $null = $p.Handle # để đọc được mã thoát khi tiến trình dừng
  Set-Content (Join-Path $logs "app.pid") $p.Id
  $p.WaitForExit()
  Add-Content $log "$(Get-Date -Format s) Phần mềm dừng (mã $($p.ExitCode)), khởi động lại sau 10 giây"
  Start-Sleep 10
}
