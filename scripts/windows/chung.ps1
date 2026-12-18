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
      # Tiến trình con có thể đã tắt theo tiến trình cha: bỏ qua lỗi "not found"
      if ($id) { try { & cmd.exe /c "taskkill /PID $id /T /F >nul 2>&1" } catch { } }
      Remove-Item $pidFile -Force -ErrorAction SilentlyContinue
    }
  }
}

# Phần mềm đang nghe ở cổng chưa?
function Test-AppUp($port) {
  return [bool](Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)
}

# Cổng cơ sở dữ liệu: lấy từ DATABASE_URL (hoặc PGPORT) trong file .env, mặc định 55432
function Get-DbPort($root) {
  $lines = Get-Content (Join-Path $root ".env") -ErrorAction SilentlyContinue
  $url = $lines | Where-Object { $_ -match "^\s*DATABASE_URL\s*=" } | Select-Object -First 1
  if ($url -and $url -match "@[^:/]+:(\d+)/") { return [int]$Matches[1] }
  $pg = $lines | Where-Object { $_ -match "^\s*PGPORT\s*=\s*(\d+)" } | Select-Object -First 1
  if ($pg -and $pg -match "(\d+)\s*$") { return [int]$Matches[1] }
  return 55432
}

# Cơ sở dữ liệu có nhận kết nối không? (thử mở kết nối tới 127.0.0.1, chờ tối đa 3 giây)
function Test-DbUp($port) {
  $c = New-Object System.Net.Sockets.TcpClient
  try {
    $t = $c.ConnectAsync("127.0.0.1", $port)
    return ($t.Wait(3000) -and $c.Connected)
  } catch {
    return $false
  } finally {
    $c.Close()
  }
}
