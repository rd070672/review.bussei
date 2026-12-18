@echo off
setlocal
cd /d "%~dp0"
set "PYTHONUTF8=1"
set "MODE=--watch"
if not "%~2"=="" goto usage
if "%~1"=="" goto run
if /i "%~1"=="--now" (
    set "MODE=--now"
    goto run
)
if /i "%~1"=="--check-source" (
    set "MODE=--check-source"
    goto run
)
:usage
echo Usage: Start-Arxiv.cmd [--now ^| --check-source]
exit /b 2
:run
set "DEPS=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies"
set "PY=%DEPS%\python\python.exe"
"%SystemRoot%\System32\where.exe" /q git.exe
if errorlevel 1 if exist "%DEPS%\native\git\cmd\git.exe" set "PATH=%DEPS%\native\git\cmd;%PATH%"
if exist "%PY%" (
    "%PY%" -B scripts\daily.py %MODE%
) else (
    py -3 -B scripts\daily.py %MODE%
)
set "RESULT=%ERRORLEVEL%"
if "%MODE%"=="--watch" pause
exit /b %RESULT%
