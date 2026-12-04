@echo off
echo === Auto Clipper setup ===
where python >nul 2>nul || (echo Python not found. Install it from https://www.python.org/downloads/ and TICK "Add python.exe to PATH". & pause & exit /b 1)
python -m pip install --upgrade pip
python -m pip install -r "%~dp0requirements.txt" || (echo Install failed. & pause & exit /b 1)
where ffmpeg >nul 2>nul || (echo Installing FFmpeg... & winget install --id Gyan.FFmpeg -e --accept-source-agreements --accept-package-agreements)
echo.
echo Setup finished. If FFmpeg was just installed, close this window and open a new one before running clip.bat.
pause
