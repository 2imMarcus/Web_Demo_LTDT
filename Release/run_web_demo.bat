@echo off
chcp 65001 >nul
title Sudoku Graph Lab & Game - Web Server (HCMUE)
echo =======================================================================
echo   SUDOKU GRAPH LAB ^& GAME - CHE DO WEB SERVER (TRINH DUYET)
echo   Khoa CNTT - Truong DH Su Pham TP.HCM (HCMUE)
echo =======================================================================
echo.

where python >nul 2>nul
if %errorlevel% neq 0 (
    echo Khong tim thay Python trong PATH. Dang mo truc tiep file index.html...
    start "" "%~dp0web_demo\index.html"
    exit /b 0
)

python "%~dp0..\run_web_demo.py"
if %errorlevel% neq 0 pause
