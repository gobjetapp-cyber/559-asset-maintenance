@echo off
rem Xoa du lieu mau (16 may mau, phieu sua chua mau, vat tu mau, tai khoan mau).
rem Giu nguyen tai san co dinh, CCDC, tai khoan nhan vien that. Tu sao luu truoc khi xoa.
chcp 65001 >nul
cd /d "%~dp0.."
echo Buoc 1: sao luu du lieu truoc khi xoa...
call npx tsx --conditions=react-server scripts/sao-luu.ts
if errorlevel 1 (
  echo Sao luu khong thanh cong nen chua xoa. Kiem tra phan mem dang chay.
  pause
  exit /b 1
)
echo.
echo Buoc 2: liet ke du lieu mau se xoa...
call npx tsx --conditions=react-server scripts/xoa-du-lieu-mau.ts
if errorlevel 1 ( pause & exit /b 1 )
echo.
choice /C CK /M "Xoa du lieu mau? C = co, K = khong"
if errorlevel 2 ( echo Da huy, chua xoa gi. & pause & exit /b 0 )
call npx tsx --conditions=react-server scripts/xoa-du-lieu-mau.ts xoa
pause
