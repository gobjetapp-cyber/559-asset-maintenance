@echo off
rem Nhap danh muc TSCD va cong cu dung cu tu file Excel kiem ke.
rem Cach dung: keo tha file Excel vao tep nay (phan mem dang chay).
chcp 65001 >nul
cd /d "%~dp0.."
if "%~1"=="" (
  echo Keo tha file Excel danh muc TSCD - CCDC vao tep NHAP-DANH-MUC.bat de nhap.
  pause
  exit /b 1
)
echo Buoc 1: sao luu du lieu truoc khi nhap...
call npx tsx --conditions=react-server scripts/sao-luu.ts
if errorlevel 1 (
  echo Sao luu khong thanh cong nen chua nhap. Kiem tra phan mem dang chay.
  pause
  exit /b 1
)
echo.
echo Buoc 2: xem truoc noi dung file...
call npx tsx --conditions=react-server scripts/nhap-danh-muc.ts "%~1"
if errorlevel 1 ( pause & exit /b 1 )
echo.
choice /C CK /M "Ghi vao phan mem? C = co, K = khong"
if errorlevel 2 ( echo Da huy, chua ghi gi. & pause & exit /b 0 )
call npx tsx --conditions=react-server scripts/nhap-danh-muc.ts "%~1" ghi
pause
