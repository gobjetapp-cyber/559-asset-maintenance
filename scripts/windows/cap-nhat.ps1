# Cập nhật phần mềm 559 Bảo trì lên bản mới. Dữ liệu được sao lưu trước khi cập nhật.
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$root = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
Set-Location $root
. (Join-Path $PSScriptRoot "chung.ps1")
function Chay($exe, [string[]]$argv) {
  & $exe @argv
  if ($LASTEXITCODE -ne 0) { throw "Lệnh '$exe $($argv -join ' ')' bị lỗi (mã $LASTEXITCODE)" }
}
try {
  Write-Host "=== CẬP NHẬT PHẦN MỀM 559 BẢO TRÌ ===" -ForegroundColor Green
  Write-Host "[1] Sao lưu dữ liệu trước khi cập nhật"
  Chay "node" @("scripts/db.mjs", "start")
  Chay "npx.cmd" @("tsx", "--conditions=react-server", "scripts/sao-luu.ts")
  Write-Host "[2] Dừng phần mềm và cơ sở dữ liệu (Windows khóa file khi đang chạy)"
  Stop-App $root
  Chay "node" @("scripts/db.mjs", "stop")
  if ((Test-Path (Join-Path $root ".git")) -and (Get-Command git -ErrorAction SilentlyContinue)) {
    Write-Host "[3] Lấy bản mới"
    Chay "git" @("pull", "--ff-only")
  } else {
    Write-Host "[3] Không có git: dùng mã nguồn đang có trong thư mục (đã chép bản mới vào trước)."
  }
  Write-Host "[4] Cập nhật thư viện"
  Chay "npm.cmd" @("ci", "--include=dev", "--no-audit", "--no-fund")
  Write-Host "[5] Cập nhật cơ sở dữ liệu"
  Chay "node" @("scripts/db.mjs", "start")
  Chay "npx.cmd" @("prisma", "migrate", "deploy")
  Write-Host "[6] Đóng gói phần mềm"
  Chay "npx.cmd" @("next", "build")
  Write-Host "[7] Chạy lại phần mềm"
  Start-Process powershell -WindowStyle Hidden -ArgumentList "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "`"$root\scripts\windows\chay.ps1`""
  Write-Host "=== CẬP NHẬT XONG ===" -ForegroundColor Green
} catch {
  Write-Host "LỖI: $($_.Exception.Message)" -ForegroundColor Red
  Write-Host "Dữ liệu đã được sao lưu ở bước 1. Chụp màn hình này gửi lại để được hỗ trợ."
}
Read-Host "Bấm Enter để đóng cửa sổ"
