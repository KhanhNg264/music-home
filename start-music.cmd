@echo off
setlocal
if not exist "%~dp0backend\.venv\Scripts\python.exe" (
    echo Set up the backend Python environment first. See README.md.
    exit /b 1
)
if not exist "%~dp0frontend\node_modules\.bin\vite.cmd" (
    echo Install the frontend dependencies first. See README.md.
    exit /b 1
)
start "Music Home - Backend" /D "%~dp0backend" "%ComSpec%" /k .venv\Scripts\python.exe -m uvicorn main:app --reload
start "Music Home - Frontend" /D "%~dp0frontend" "%ComSpec%" /k npm.cmd run dev -- --port 5173 --strictPort
