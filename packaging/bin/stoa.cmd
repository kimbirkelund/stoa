@echo off
rem The installed `stoa` command on Windows (RCL-35 to RCL-37). It is in the `bin` directory of the
rem app's resources. Delayed expansion is off, because it would remove `!` from arguments.
setlocal EnableExtensions DisableDelayedExpansion
call :find_bin

rem The first argument without its quotes, as one inside it would break the comparisons. The first
rem `set` has none of its own, so that those of the argument still protect an `&` in it.
set STOA_WORD=%1
if defined STOA_WORD set "STOA_WORD=%STOA_WORD:"=%"

rem These words are those of src/cli/commandWords.ts; a unit test compares them.
if "%STOA_WORD%"=="workspaces" goto client
if "%STOA_WORD%"=="commands" goto client
if "%STOA_WORD%"=="run" goto client

rem `start` does not wait for the app to end. It leaves the exit code alone when it succeeds, and
rem clearing a variable that is not set makes that 1, so `(call )` sets it to 0 first.
set "STOA_WORD="
(call )
start "" "%STOA_BIN%..\..\Stoa.exe" %*
exit /b

rem Outside a subroutine, the path of the script is wrong when it is called by its quoted name from
rem PATH.
:find_bin
set "STOA_BIN=%~dp0"
exit /b

rem A command script waits for the app, although that is a GUI program. It is the last command, so its
rem exit code is that of the script; `exit /b` with a code does not reach every caller, such as `||`.
:client
set "STOA_WORD="
set "NODE_OPTIONS="
set "ELECTRON_RUN_AS_NODE=1"
"%STOA_BIN%..\..\Stoa.exe" "%STOA_BIN%..\app.asar\out\backend\cli.js" %*
