@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1 || goto :missing
where npm.cmd >nul 2>&1 || goto :missing
if exist "backend\.venv\Scripts\python.exe" goto :install
py -3.11 -m venv backend\.venv 2>nul || py -3.12 -m venv backend\.venv 2>nul || python -m venv backend\.venv || goto :missing
:install
backend\.venv\Scripts\python.exe -m pip install --upgrade pip || goto :failed
backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt || goto :failed
if not exist "backend\.env" copy /Y "backend\.env.example" "backend\.env" >nul
call npm.cmd --prefix frontend install --no-audit --no-fund || goto :failed
echo GitChat setup complete. For generated answers set GEMINI_API_KEY in backend\.env.
echo Run start.bat to open the local servers.
exit /b 0
:missing
echo Python 3.11 or 3.12 and Node.js 22.12+ with npm are required.
:failed
echo Setup failed. Review the messages above and see README.md.
exit /b 1

