@echo off
rem The `stoa` command on Windows (RCL-35 to RCL-37). Installed, it is in the `bin` directory of the
rem app's resources. In a checkout it runs the build in `out` (RCL-39). Delayed expansion is off,
rem because it would remove `!` from arguments.
setlocal EnableExtensions DisableDelayedExpansion
call :find_bin
set "STOA_CHECKOUT="
set "STOA_EXE=%STOA_BIN%..\..\Stoa.exe"
set "STOA_CLIENT=%STOA_BIN%..\app.asar\out\backend\cli.js"
if exist "%STOA_BIN%..\..\node_modules\electron\dist\electron.exe" call :use_checkout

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
if defined STOA_CHECKOUT goto app_of_checkout
start "" "%STOA_EXE%" %*
exit /b

rem Plain Electron takes the path of the app first.
:app_of_checkout
start "" "%STOA_EXE%" "%STOA_CHECKOUT%" %*
exit /b

rem Outside a subroutine, the path of the script is wrong when it is called by its quoted name from
rem PATH.
:find_bin
set "STOA_BIN=%~dp0"
exit /b

rem A terminal section of a development app has ELECTRON_RENDERER_URL; another app would load that
rem server.
:use_checkout
for %%I in ("%STOA_BIN%..\..") do set "STOA_CHECKOUT=%%~fI"
set "STOA_EXE=%STOA_CHECKOUT%\node_modules\electron\dist\electron.exe"
set "STOA_CLIENT=%STOA_CHECKOUT%\out\backend\cli.js"
set "ELECTRON_RENDERER_URL="
exit /b

rem A command script waits for the app, although that is a GUI program. It is the last command, so its
rem exit code is that of the script; `exit /b` with a code does not reach every caller, such as `||`.
:client
set "STOA_WORD="
set "NODE_OPTIONS="
set "ELECTRON_RUN_AS_NODE=1"
if defined STOA_CHECKOUT set "STOA_APP_PATH=%STOA_CHECKOUT%"
"%STOA_EXE%" "%STOA_CLIENT%" %*
