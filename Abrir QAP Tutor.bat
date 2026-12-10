@echo off
title QAP Tutor - Aplicativo Desktop
cd /d "%~dp0"
set "PATH=C:\Program Files\nodejs;%PATH%"

echo ====================================================
echo   QAP TUTOR - INSTRUCAO TATICA POR VOZ
echo   Abrindo em modo Aplicativo Desktop...
echo   (Mantenha esta janela minimizada enquanto estuda)
echo ====================================================
echo.

:: Abre em modo janela de aplicativo nativo (Edge ou Chrome)
set "EDGE_EXE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE_EXE%" set "EDGE_EXE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
set "CHROME_EXE=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME_EXE%" set "CHROME_EXE=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"

if exist "%EDGE_EXE%" (
  start "" cmd /c "timeout /t 3 /nobreak >nul & start \"\" \"%EDGE_EXE%\" --app=http://localhost:3000"
) else if exist "%CHROME_EXE%" (
  start "" cmd /c "timeout /t 3 /nobreak >nul & start \"\" \"%CHROME_EXE%\" --app=http://localhost:3000"
) else (
  start "" cmd /c "timeout /t 3 /nobreak >nul & start http://localhost:3000"
)

:: Se o servidor ja estiver rodando na porta 3000, nao duplica
netstat -ano | findstr ":3000 " | findstr "LISTENING" >nul
if %errorlevel%==0 (
  echo Servidor ja esta ativo na porta 3000! Abrindo aplicativo...
  timeout /t 4 /nobreak >nul
  exit /b 0
)

call npm.cmd run dev -- -H 0.0.0.0 -p 3000
pause
