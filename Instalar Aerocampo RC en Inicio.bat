@echo off
chcp 65001 >nul
title Instalar Aerocampo RC en Inicio
cd /d "%~dp0"

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0launcher\instalar-en-inicio.ps1"
echo.
pause
