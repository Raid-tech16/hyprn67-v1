@echo off
rem HYPRN-67 v1.0.0 offline launcher. Double-click to start; close this window to stop.
rem The script policy is relaxed for this one window only; no setting on the computer is changed.
title HYPRN-67 v1.0.0
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0launch.ps1" %*
if errorlevel 1 pause
