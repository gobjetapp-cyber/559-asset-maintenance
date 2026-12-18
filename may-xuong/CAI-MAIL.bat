@echo off
rem Cai tai khoan Gmail de phan mem gui mail thong bao (phieu sua chua, lich bao tri moi sang).
rem Can "mat khau ung dung" 16 ky tu cua Google, khong phai mat khau Gmail thuong.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0..\scripts\windows\cai-mail.ps1"
