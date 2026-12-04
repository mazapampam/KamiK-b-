@echo off
setlocal

set "CHROME="
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not defined CHROME if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "CHROME=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not defined CHROME if exist "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe" set "CHROME=%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"

if not defined CHROME (
  echo No se encontro Google Chrome. Instala Chrome y vuelve a intentarlo.
  pause
  exit /b 1
)

set "CONFIGURAR_IMPRESORA=%~dp0Configurar-Impresora-POS58.ps1"
if not exist "%CONFIGURAR_IMPRESORA%" (
  echo No se encontro el configurador de la impresora POS58.
  pause
  exit /b 1
)

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%CONFIGURAR_IMPRESORA%"
if errorlevel 1 (
  pause
  exit /b 1
)

start "" "%CHROME%" --kiosk --kiosk-printing --disable-print-preview "--user-data-dir=%LOCALAPPDATA%\KamiKoboPOS-Kiosco" "https://mazapampam.github.io/KamiK-b-/pages/login.html"
