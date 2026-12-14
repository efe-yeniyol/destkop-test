@echo off
rem Desktop Test launcher
start "" powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0app\engine.ps1"
exit /b
