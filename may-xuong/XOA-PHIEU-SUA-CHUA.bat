@echo off
rem CHI ADMIN (nguoi quan tri phan mem) DUNG.
rem Xoa han phieu sua chua nhap nham / phieu thu, vi du: XOA-PHIEU-SUA-CHUA.bat SC-2612-0001 SC-2612-0002
rem Buoc 1 chi liet ke phieu va moi du lieu lien quan, chua xoa gi.
rem Chon C thi tu sao luu truoc roi moi xoa. Vat tu da xuat cho phieu duoc tra lai kho. Nhat ky he thong cu giu nguyen.
chcp 65001 >nul
cd /d "%~dp0.."
set "MA=%*"
if "%MA%"=="" set /p "MA=Nhap ma phieu can xoa (nhieu phieu cach nhau dau cach): "
if "%MA%"=="" ( echo Chua nhap ma phieu. & pause & exit /b 1 )
echo.
echo Buoc 1: liet ke phieu va du lieu lien quan (chua xoa)...
call npx tsx --conditions=react-server scripts/xoa-phieu-sua-chua.ts %MA%
if errorlevel 1 ( pause & exit /b 1 )
echo.
choice /C CK /M "Xoa han cac phieu tren? (tu sao luu truoc) C = co, K = khong"
if errorlevel 2 ( echo Da huy, chua xoa gi. & pause & exit /b 0 )
call npx tsx --conditions=react-server scripts/xoa-phieu-sua-chua.ts %MA% xoa
pause
