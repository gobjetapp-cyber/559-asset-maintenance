@echo off
rem Sao luu du lieu ngay (vao thu muc da chon trong Cai dat)
cd /d "%~dp0.."
call npx tsx --conditions=react-server scripts/sao-luu.ts
pause
