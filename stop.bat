@echo off
setlocal
cd /d "%~dp0"
if not exist ".run" mkdir ".run"
echo stop>".run\stop"
echo Stop requested for GitChat servers launched by start.bat.

