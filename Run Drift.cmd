@echo off
setlocal
cd /d "%~dp0"
set "PATH=%LOCALAPPDATA%\RideTools\jdk-21.0.13.1+2\bin;%JAVA_HOME%\bin;%PATH%"
if not exist "target\drift.jar" (
  call drift.cmd
  exit /b
)
if not defined PORT set "PORT=8080"
echo Open http://127.0.0.1:%PORT% after Drift starts.
echo Press Ctrl+C to stop.
java -jar target\drift.jar
if errorlevel 1 pause
