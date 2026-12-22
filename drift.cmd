@echo off
setlocal
cd /d "%~dp0"
set "TOOLS=%LOCALAPPDATA%\RideTools"
if exist "%TOOLS%\jdk-21.0.13.1+2\bin\java.exe" set "JAVA_HOME=%TOOLS%\jdk-21.0.13.1+2"
set "PATH=%JAVA_HOME%\bin;%TOOLS%\apache-maven-3.9.16\bin;%PATH%"
set "MAVEN_OPTS=-Djava.net.preferIPv4Stack=true %MAVEN_OPTS%"
if not "%~1"=="" (
  call mvn.cmd %*
  exit /b
)
call mvn.cmd -q -DskipTests package
if errorlevel 1 exit /b 1
java -jar target\drift.jar
