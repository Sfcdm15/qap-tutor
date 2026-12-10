@echo off
title Instalador de Atalho Desktop - QAP Tutor
cd /d "%~dp0"
echo Criando atalho do aplicativo QAP Tutor na sua Area de Trabalho...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$WshShell = New-Object -ComObject WScript.Shell; " ^
  "$Desktop = [Environment]::GetFolderPath('Desktop'); " ^
  "$Shortcut = $WshShell.CreateShortcut((Join-Path $Desktop 'QAP Tutor.lnk')); " ^
  "$Shortcut.TargetPath = (Join-Path '%~dp0' 'Abrir QAP Tutor.bat'); " ^
  "$Shortcut.WorkingDirectory = '%~dp0'; " ^
  "$Shortcut.IconLocation = (Join-Path '%~dp0' 'public\icons\qap-tutor.ico'); " ^
  "$Shortcut.Description = 'QAP Tutor - Instrucao Tatica por Voz'; " ^
  "$Shortcut.Save();"
echo.
echo [OK] Atalho "QAP Tutor" criado na Area de Trabalho com icone tatico!
echo Agora basta clicar duas vezes no icone "QAP Tutor" no seu Desktop.
pause
