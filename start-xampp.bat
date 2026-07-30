@echo off
echo ========================================
echo   SME PWA - Backend Starter (XAMPP)
echo ========================================
echo.
echo Step 1: Make sure XAMPP MySQL is running
echo    Start XAMPP Control Panel and start MySQL
echo.
echo Step 2: Install dependencies
cd /d "%~dp0"
call npm install
if %errorlevel% neq 0 (
    echo Failed to install dependencies
    pause
    exit /b 1
)
echo.
echo Step 3: Run database migrations
node src/migrate.js
if %errorlevel% neq 0 (
    echo Migration failed - make sure MySQL is running
    pause
    exit /b 1
)
echo.
echo Step 4: Start the backend server
echo    API will be available at http://localhost:3001
echo.
node src/index.js
pause
