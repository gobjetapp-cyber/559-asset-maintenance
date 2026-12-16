# Dừng phần mềm 559 Bảo trì và cơ sở dữ liệu (dùng trước khi cập nhật hoặc bảo dưỡng máy).
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$root = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
Set-Location $root
. (Join-Path $PSScriptRoot "chung.ps1")
Stop-App $root
& node scripts/db.mjs stop
Write-Host "Đã dừng phần mềm."
