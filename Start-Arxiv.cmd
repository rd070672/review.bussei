@echo off
setlocal
cd /d "%~dp0"
set "PYTHONUTF8=1"
set "MODE=--menu"
if not "%~3"=="" goto usage
if /i "%~1"=="--now" (
    set "MODE=--now"
    if "%~2"=="" goto run
    if /i "%~2"=="--notify" (
        set "MODE=--now --notify"
        goto run
    )
    if /i "%~2"=="--no-notify" (
        set "MODE=--now --no-notify"
        goto run
    )
    goto usage
)
if not "%~2"=="" goto usage
if "%~1"=="" goto run
if /i "%~1"=="--check-source" (
    set "MODE=--check-source"
    goto run
)
:usage
echo Usage: Start-Arxiv.cmd [--now [--notify ^| --no-notify] ^| --check-source]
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
if "%MODE%"=="--menu" if not "%RESULT%"=="0" pause
exit /b %RESULT%
