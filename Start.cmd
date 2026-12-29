@echo off
setlocal
cd /d "%~dp0"
if exist "%~dp0FragForm.exe" (
    start "" "%~dp0FragForm.exe"
    exit /b
)
if exist "%~dp0dist\FragForm.exe" (
    start "" "%~dp0dist\FragForm.exe"
    exit /b
)
set "RUNTIME=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe"
if exist "%RUNTIME%" (
    "%RUNTIME%" -B app.py
    goto :done
)
py -3 -c "import sys;sys.exit(sys.version_info[:2] < (3,10))" >nul 2>nul
if not errorlevel 1 (
    py -3 -B app.py
    goto :done
)
python -c "import sys;sys.exit(sys.version_info[:2] < (3,10))" >nul 2>nul
if not errorlevel 1 (
    python -B app.py
    goto :done
)
echo Download FragForm.exe from Releases or install Python 3.10+.
pause
exit /b 1
:done
if errorlevel 1 pause
