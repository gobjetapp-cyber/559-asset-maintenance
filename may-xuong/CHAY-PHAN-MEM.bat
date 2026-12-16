@echo off
rem Chay lai phan mem neu dang tat
start "" /min powershell -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "%~dp0..\scripts\windows\chay.ps1"
echo Da bat phan mem. Doi khoang 30 giay roi mo trinh duyet.
timeout /t 5
