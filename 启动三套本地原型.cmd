@echo off
setlocal
pushd "%~dp0"
set "LX_PREVIEW_PY=python"
if exist "D:\software\anaconde\python.exe" set "LX_PREVIEW_PY=D:\software\anaconde\python.exe"
set "LX_PREVIEW_URL=http://127.0.0.1:8127/concepts/?lang=zh-CN"
"%LX_PREVIEW_PY%" -c "import json, urllib.request; r=urllib.request.urlopen('http://127.0.0.1:8127/api/ui-demo?catalog=1',timeout=2); assert 'products' in json.load(r)" >nul 2>&1
if not errorlevel 1 (
    start "" "%LX_PREVIEW_URL%"
    popd
    exit /b 0
)
if not exist "frontend\out\concepts\index.html" (
    echo Build frontend first: npm run build
    pause
    popd
    exit /b 1
)
echo Open %LX_PREVIEW_URL% in your browser.
"%LX_PREVIEW_PY%" "backend\server.py" --host 127.0.0.1 --port 8127
if errorlevel 1 pause
popd
