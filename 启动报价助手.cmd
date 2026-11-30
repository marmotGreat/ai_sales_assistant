@echo off
setlocal
pushd "%~dp0"
echo http://127.0.0.1:8126
python "backend\server.py"
if errorlevel 1 pause
popd
