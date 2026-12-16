# Hàm dùng chung cho các script Windows của phần mềm 559.

# Đọc cổng chạy phần mềm từ file .env (mặc định 3000)
function Get-Port($root) {
  $line = Get-Content (Join-Path $root ".env") -ErrorAction SilentlyContinue | Where-Object { $_ -match "^\s*PORT\s*=\s*(\d+)" } | Select-Object -First 1
  if ($line -and $line -match "(\d+)\s*$") { return [int]$Matches[1] }
  return 3000
}

# Dừng phần mềm: dừng vòng tự khởi động lại trước, rồi dừng máy chủ web (theo số tiến trình đã ghi)
function Stop-App($root) {
  foreach ($f in @("chay.pid", "app.pid")) {
    $pidFile = Join-Path $root "logs\$f"
    if (Test-Path $pidFile) {
      $id = [int](Get-Content $pidFile -ErrorAction SilentlyContinue | Select-Object -First 1)
      if ($id) { & taskkill.exe /PID $id /T /F 2>&1 | Out-Null }
      Remove-Item $pidFile -Force -ErrorAction SilentlyContinue
    }
  }
}

# Phần mềm đang nghe ở cổng chưa?
function Test-AppUp($port) {
  return [bool](Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)
}
