# Chạy phần mềm 559 Bảo trì (tự chạy khi đăng nhập Windows, chạy ẩn).
# Nếu phần mềm bị tắt bất ngờ, tự khởi động lại sau 10 giây.
# Cơ sở dữ liệu (PostgreSQL chạy kèm) được kiểm tra mỗi 30 giây; nếu tắt riêng thì tự bật lại.
$ErrorActionPreference = "Continue"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8 # đọc đúng tiếng Việt từ node
$root = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
Set-Location $root
. (Join-Path $PSScriptRoot "chung.ps1")
$port = Get-Port $root
$dbPort = Get-DbPort $root
$dbCheckMs = 30000
$logs = Join-Path $root "logs"
New-Item -ItemType Directory -Force -Path $logs | Out-Null
# Chỉ giữ nhật ký 14 ngày gần nhất
Get-ChildItem $logs -Filter "*.log" | Where-Object LastWriteTime -lt (Get-Date).AddDays(-14) | Remove-Item -Force -ErrorAction SilentlyContinue

if (Test-AppUp $port) { exit 0 } # đang chạy rồi
Set-Content (Join-Path $logs "chay.pid") $PID

function Write-Log($msg) {
  $log = Join-Path $logs "phan-mem-$(Get-Date -Format yyyyMMdd).log"
  Add-Content $log "$(Get-Date -Format s) $msg" -Encoding UTF8
}

# Bật cơ sở dữ liệu nếu đang tắt. db.mjs tự kiểm tra trước nên không bật trùng khi nó đang chạy.
# Chỉ 1 vòng lặp này gọi, lần lượt từng lần, nên không có 2 lệnh bật chạy cùng lúc.
function Start-Db {
  $log = Join-Path $logs "phan-mem-$(Get-Date -Format yyyyMMdd).log"
  $out = & node scripts/db.mjs start 2>&1 | Out-String
  $ok = ($LASTEXITCODE -eq 0)
  Add-Content $log $out.Trim() -Encoding UTF8
  return $ok
}

$dbDownSince = $null
while ($true) {
  $day = Get-Date -Format "yyyyMMdd"
  Write-Log "Khởi động cơ sở dữ liệu"
  $null = Start-Db
  Write-Log "Khởi động phần mềm ở cổng $port"
  $p = Start-Process node -ArgumentList "node_modules\next\dist\bin\next", "start", "-H", "0.0.0.0", "-p", "$port" `
    -WorkingDirectory $root -NoNewWindow -PassThru `
    -RedirectStandardOutput (Join-Path $logs "web-$day.log") -RedirectStandardError (Join-Path $logs "web-loi-$day.log")
  $null = $p.Handle # để đọc được mã thoát khi tiến trình dừng
  Set-Content (Join-Path $logs "app.pid") $p.Id
  # Chờ phần mềm dừng; trong lúc chờ, cứ 30 giây kiểm tra cơ sở dữ liệu một lần
  while (-not $p.WaitForExit($dbCheckMs)) {
    if (Test-DbUp $dbPort) {
      if ($dbDownSince) {
        Write-Log "Cơ sở dữ liệu đã chạy lại bình thường"
        $dbDownSince = $null
      }
      continue
    }
    if (-not $dbDownSince) { $dbDownSince = Get-Date }
    Write-Log "Cơ sở dữ liệu (cổng $dbPort) không phản hồi, đang bật lại"
    if (Start-Db) {
      if (Test-DbUp $dbPort) { Write-Log "Đã bật lại cơ sở dữ liệu"; $dbDownSince = $null }
      else { Write-Log "Đã gọi bật cơ sở dữ liệu nhưng cổng $dbPort chưa nhận kết nối, sẽ thử lại sau 30 giây" }
    } else {
      Write-Log "Bật lại cơ sở dữ liệu không thành công (xem file .pgdata.log), sẽ thử lại sau 30 giây"
    }
  }
  Write-Log "Phần mềm dừng (mã $($p.ExitCode)), khởi động lại sau 10 giây"
  Start-Sleep 10
}
