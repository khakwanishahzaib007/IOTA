@echo off
setlocal
set "VID=%~1"
if "%VID%"=="" set /p "VID=Drag your video into this window and press Enter: "
set VID=%VID:"=%
python "%~dp0auto_clipper.py" "%VID%" %2 %3 %4 %5 %6 %7 %8 %9
echo.
pause
