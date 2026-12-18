@echo off
setlocal
set "GIT_PAGER=cat"
cd /d "%~dp0" || exit /b 1
set "PYTHONUTF8=1"
set "DEPS=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies"
set "PY=%DEPS%\python\python.exe"
"%SystemRoot%\System32\where.exe" /q git.exe
if errorlevel 1 (
    if not exist "%DEPS%\native\git\cmd\git.exe" (
        echo Git not found. Install Git or add git.exe to PATH. 1>&2
        exit /b 1
    )
    set "PATH=%DEPS%\native\git\cmd;%PATH%"
)
if exist "%PY%" (
    "%PY%" -B scripts\update_articles.py %*
) else (
    py -3 -B scripts\update_articles.py %*
)
exit /b %ERRORLEVEL%
