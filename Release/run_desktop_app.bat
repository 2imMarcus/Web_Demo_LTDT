@echo off
chcp 65001 >nul
title Sudoku Graph Lab & Game - Desktop App (HCMUE)
echo =======================================================================
echo   SUDOKU GRAPH LAB ^& GAME - CHE DO UNG DUNG DESKTOP (APP MODE)
echo   Khoa CNTT - Truong DH Su Pham TP.HCM (HCMUE)
echo =======================================================================
echo.

where python >nul 2>nul
if %errorlevel% neq 0 (
    echo Khong tim thay Python trong PATH. Dang mo truc tiep bang trinh duyet...
    start "" "%~dp0web_demo\index.html"
    exit /b 0
)

python "%~dp0..\run_app.py" --mode app
if %errorlevel% neq 0 pause
