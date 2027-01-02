[CmdletBinding(DefaultParameterSetName = 'Build')]
param(
    # Install dependencies (npm install + ensure Electron binary)
    [Parameter(ParameterSetName = 'Install', Position = 0)]
    [switch]$DoInstall,

    # Build the app and its built-in plugins (npm run build)
    [Parameter(ParameterSetName = 'Build', Position = 0)]
    [switch]$DoBuild,

    # Build then run the Playwright acceptance tests
    [Parameter(ParameterSetName = 'Test', Position = 0)]
    [switch]$DoTest,

    # Run the app in development (electron-vite dev)
    [Parameter(ParameterSetName = 'Run', Position = 0)]
    [switch]$DoRun,

    # With -DoRun: also load the plugins in these directories. Each holds built plugins, one
    # per child directory, as the dist directory of a plugin project does.
    [Parameter(ParameterSetName = 'Run')]
    [string[]]$PluginDir = @(),

    # With -DoRun: open the inspector of the backend, on port 5858, with source maps
    [Parameter(ParameterSetName = 'Run')]
    [switch]$Inspect,

    # Lint and format-check (ESLint + Prettier + markdownlint + tsc + API reports)
    [Parameter(ParameterSetName = 'Lint', Position = 0)]
    [switch]$DoLint,

    # With -DoLint: auto-fix lint and formatting issues and rewrite the API reports,
    # instead of just checking
    [Parameter(ParameterSetName = 'Lint')]
    [switch]$Fix,

    # Launch the Storybook component showcase locally in the browser
    [Parameter(ParameterSetName = 'Storybook', Position = 0)]
    [switch]$DoStorybook,

    # With -DoStorybook: build the static showcase site (storybook-static/)
    # instead of serving it — used by the GitHub Pages workflow
    [Parameter(ParameterSetName = 'Storybook')]
    [switch]$Static,

    # Build, then run the command-line client with the arguments that follow. Standard output
    # holds only what the client prints, and the exit code is the client's.
    [Parameter(ParameterSetName = 'Cli', Position = 0)]
    [switch]$DoCli,

    # The client's -w. It is a parameter here because PowerShell would otherwise take -w for
    # the start of one of its own, such as -WarningAction; an exact alias wins from those.
    [Parameter(ParameterSetName = 'Cli')]
    [Alias('w')]
    [string]$Workspace,

    # With -DoCli: the other arguments of the client
    [Parameter(ParameterSetName = 'Cli', ValueFromRemainingArguments)]
    [string[]]$CliArguments = @(),

    [Parameter(ParameterSetName = 'Build')]
    [Parameter(ParameterSetName = 'Cli')]
    [Parameter(ParameterSetName = 'Test')]
    [Parameter(ParameterSetName = 'Run')]
    [Parameter(ParameterSetName = 'Lint')]
    [Parameter(ParameterSetName = 'Storybook')]
    [switch]$SkipInstall,

    [Parameter(ParameterSetName = 'Cli')]
    [Parameter(ParameterSetName = 'Test')]
    [switch]$SkipBuild,

    # Which test tiers to run (see docs/testing.md). Defaults to all three. Not part of
    # All: SystemBackground and SystemForeground, the two halves of System: the scenarios
    # that never take focus, and those tagged @foreground, which do; Packaged, the smoke
    # test of the packaged app; and Example, which builds the example plugin outside the
    # repository and needs the network.
    [Parameter(ParameterSetName = 'Test')]
    [ValidateSet('All', 'Unit', 'Component', 'System', 'SystemBackground', 'SystemForeground', 'Packaged', 'Example')]
    [string[]]$Kinds = @('All'),

    # Only run tests whose title matches this regex (Playwright -g; System, Packaged and
    # Example). It also matches the Playwright project names, so `background` or `foreground`
    # selects that whole half of the system tier.
    [Parameter(ParameterSetName = 'Test')]
    [string]$TestFilter,

    # Run tests in a headed browser/window
    [Parameter(ParameterSetName = 'Test')]
    [switch]$Headed,

    # List matching tests without running them
    [Parameter(ParameterSetName = 'Test')]
    [switch]$ListTests,

    # Only output failures
    [Parameter()]
    [switch]$Quiet
)

$PSCmdlet.MyInvocation.BoundParameters.Keys | ForEach-Object { Write-Verbose "$($PSCmdlet.MyInvocation.MyCommand)-$($_): $($PSCmdlet.MyInvocation.BoundParameters[$_])" }

$ErrorActionPreference = 'Stop';
$PSNativeCommandUseErrorActionPreference = $true
Set-StrictMode -Version 1;

# The full path of a directory for the app's --plugin-dir. Refuses what the app would ignore
# without a word: a directory that is not there, and a plugin in place of its parent.
function ResolvePluginDir([string]$Path)
{
    if (-not (Test-Path -LiteralPath $Path -PathType Container))
    {
        throw "-PluginDir: there is no directory '$Path'.";
    }
    $full = [System.IO.Path]::TrimEndingDirectorySeparator((Convert-Path -LiteralPath $Path));
    if (Test-Path -LiteralPath (Join-Path $full 'stoa-plugin.json'))
    {
        throw "-PluginDir: '$full' is itself a plugin. It takes the directory that holds plugins; did you mean '$(Split-Path $full -Parent)'?";
    }
    return $full;
}

# Before the script leaves the caller's directory, which the paths are relative to.
$pluginDirs = @($PluginDir | ForEach-Object { ResolvePluginDir $_ });
# An empty name must reach the client too, which then refuses it.
$workspaceIsGiven = $PSBoundParameters.ContainsKey('Workspace');
$callerDirectory = (Get-Location -PSProvider FileSystem).ProviderPath;

Push-Location $PSScriptRoot;
try
{
    function WriteHeader($Text, [System.ConsoleColor]$ForegroundColor)
    {
        if ($Quiet)
        {
            return
        }

        $pColor = @{}
        if ($PSBoundParameters.ContainsKey('ForegroundColor'))
        {
            $pColor = @{ ForegroundColor = $ForegroundColor }
        }

        $length = 5 + 1 + $Text.Length + 1 + 5
        Write-Host ''.PadRight($length, '#') @pColor
        Write-Host "##### $Text #####" @pColor
        Write-Host ''.PadRight($length, '#') @pColor
        Write-Host
    }

    function RunCommand([string]$Command, $Arguments, [switch]$QuietOnSuccess)
    {
        Write-Verbose "Running $Command $Arguments";
        if (-not $QuietOnSuccess)
        {
            & $Command @Arguments
            return
        }

        $captured = [System.Collections.Generic.List[object]]::new()
        try
        {
            & $Command @Arguments 2>&1 | ForEach-Object { $captured.Add($_) }
        }
        catch
        {
            $captured | Out-Host
            throw "$Command failed with exit code $LASTEXITCODE."
        }
    }

    # Returns $true when node_modules/electron has a fully extracted binary.
    # A gated/partial postinstall leaves the dir missing or a tiny stub.
    function Test-ElectronHealthy([string]$DistDir)
    {
        if (!(Test-Path $DistDir))
        {
            return $false;
        }
        $sizeBytes = (Get-ChildItem $DistDir -Recurse -File -ErrorAction SilentlyContinue |
                Measure-Object -Property Length -Sum).Sum;
        return $sizeBytes -gt 100MB;
    }

    # Electron's postinstall can be gated or only partially run in some
    # environments, leaving the binary missing or a stub that fails to launch.
    # Repair it: first by running Electron's own installer (which downloads the
    # archive to the cache and extracts it), then — if that still leaves a stub —
    # by extracting the full archive from the Electron download cache manually.
    function EnsureElectron()
    {
        $electronDir = Join-Path 'node_modules' 'electron';
        if (!(Test-Path $electronDir))
        {
            Write-Verbose 'Electron not installed yet; skipping binary check.';
            return;
        }

        $distDir = Join-Path $electronDir 'dist';
        if (Test-ElectronHealthy $distDir)
        {
            Write-Verbose 'Electron binary looks healthy.';
            return;
        }

        WriteHeader 'Repairing Electron binary' -ForegroundColor Yellow;

        # First attempt: run Electron's own install script. This downloads the
        # archive (if not already cached) and extracts it. Handles the common
        # case where the postinstall never ran at all.
        Write-Verbose 'Running electron/install.js to download/extract the binary.';
        RunCommand 'node' @((Join-Path $electronDir 'install.js')) -QuietOnSuccess:$Quiet;
        if (Test-ElectronHealthy $distDir)
        {
            Write-Verbose 'Electron binary repaired via install.js.';
            return;
        }

        # Fallback: install.js left a stub (seen with some gated postinstalls).
        # Extract the full archive from the Electron download cache manually.
        $version = (Get-Content (Join-Path $electronDir 'package.json') -Raw | ConvertFrom-Json).version;

        if ($IsWindows)
        {
            $platform = 'win32'; $exeRelative = 'electron.exe';
            $cacheRoot = Join-Path $env:LOCALAPPDATA 'electron/Cache';
        }
        elseif ($IsMacOS)
        {
            $platform = 'darwin'; $exeRelative = 'Electron.app/Contents/MacOS/Electron';
            $cacheRoot = Join-Path $HOME 'Library/Caches/electron';
        }
        else
        {
            $platform = 'linux'; $exeRelative = 'electron';
            $cacheRoot = Join-Path $HOME '.cache/electron';
        }

        $arch = switch ([System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture)
        {
            'X64' { 'x64' }
            'Arm64' { 'arm64' }
            default { throw "Unsupported architecture: $_" }
        };

        $zipName = "electron-v$version-$platform-$arch.zip";
        Write-Verbose "Looking for cached archive: $zipName under $cacheRoot";

        $zip = Get-ChildItem $cacheRoot -Recurse -Filter $zipName -ErrorAction SilentlyContinue |
            Select-Object -First 1;
        if (!$zip)
        {
            throw "Electron binary is broken and no cached archive ($zipName) was found under $cacheRoot. Try removing node_modules/electron and reinstalling.";
        }

        if (Test-Path $distDir)
        {
            Remove-Item $distDir -Recurse -Force;
        }
        New-Item -ItemType Directory -Path $distDir | Out-Null;

        Write-Verbose "Extracting $($zip.FullName) -> $distDir";
        Expand-Archive -Path $zip.FullName -DestinationPath $distDir -Force;

        Set-Content -Path (Join-Path $electronDir 'path.txt') -Value $exeRelative -NoNewline;

        if (!(Test-ElectronHealthy $distDir))
        {
            throw "Electron binary repair failed; dist is still incomplete after extracting $zipName.";
        }

        Write-Verbose 'Electron binary repaired from cache.';
    }

    function RunInstall([switch]$OnlyIfNotAlreadyInstalled)
    {
        if ($SkipInstall)
        {
            Write-Verbose 'Skipping install step as per parameter.';
            return;
        }

        if ($OnlyIfNotAlreadyInstalled -and (Test-Path 'node_modules'))
        {
            Write-Verbose 'Skipping npm install because node_modules already exists.';
            EnsureElectron;
            return;
        }

        WriteHeader 'Installing dependencies (npm install)' -ForegroundColor Cyan;
        RunCommand 'npm' @('install') -QuietOnSuccess:$Quiet;
        EnsureElectron;
    }

    function RunBuild()
    {
        if ($SkipBuild)
        {
            Write-Verbose 'Skipping build step as per parameter.';
            return;
        }

        WriteHeader 'Building (npm run build)' -ForegroundColor Cyan;
        RunCommand 'npm' @('run', 'build') -QuietOnSuccess:$Quiet;
    }

    function ShouldRunKind([string]$Kind)
    {
        # These run only when asked for by name, which keeps the default run fast.
        $onlyByName = @('SystemBackground', 'SystemForeground', 'Packaged', 'Example');
        return (($Kinds -contains 'All') -and ($Kind -notin $onlyByName)) -or ($Kinds -contains $Kind);
    }

    # The Playwright projects of the system tier that the kinds ask for. System is both.
    function GetSystemProject()
    {
        if (ShouldRunKind 'System')
        {
            return 'background', 'foreground';
        }
        if (ShouldRunKind 'SystemBackground')
        {
            'background';
        }
        if (ShouldRunKind 'SystemForeground')
        {
            'foreground';
        }
    }

    function RunPlaywright([string[]]$Arguments = @())
    {
        $a = @('playwright', 'test') + $Arguments;
        if ($TestFilter)
        {
            $a += @('-g', $TestFilter);
        }
        if ($Headed)
        {
            $a += '--headed';
        }
        if ($ListTests)
        {
            $a += '--list';
        }

        RunCommand 'npx' $a;
    }

    # Sets an environment variable, or removes it when the value is $null. A .NET call
    # would be given '' for $null, and so leave an empty variable behind.
    function SetEnvironment([string]$Name, $Value)
    {
        if ($null -eq $Value)
        {
            Remove-Item "Env:$Name" -ErrorAction Ignore;
        }
        else
        {
            Set-Item "Env:$Name" $Value;
        }
    }

    # Only warns when it fails, so as not to hide the outcome of what used the directory.
    # Tries for some seconds: on Windows, a process that is still ending locks its files.
    function RemoveTemporaryDirectory([string]$Path)
    {
        for ($attempt = 1; Test-Path $Path; $attempt++)
        {
            try
            {
                Remove-Item $Path -Recurse -Force;
            }
            catch
            {
                if ($attempt -ge 10)
                {
                    Write-Warning "Could not remove the temporary directory ${Path}: $_";
                    return;
                }
                Start-Sleep -Milliseconds 500;
            }
        }
    }

    # Packages the app into a temporary directory and tests the packaged executable.
    # The directory is outside the repository, so that the app cannot find a module
    # in node_modules here that is missing from the package.
    function RunPackagedTest()
    {
        $playwrightArguments = @('--config', 'tests/packaged/playwright.config.ts');
        if ($ListTests)
        {
            RunPlaywright $playwrightArguments;
            return;
        }

        # Without these, electron-builder signs with a certificate that it finds in
        # the environment or in the keychain.
        $signing = @{ CSC_IDENTITY_AUTO_DISCOVERY = 'false'; CSC_LINK = $null; WIN_CSC_LINK = $null };
        $packageDir = Join-Path ([System.IO.Path]::GetTempPath()) "stoa-packaged-$([guid]::NewGuid())";
        $saved = @{};
        foreach ($name in @($signing.Keys) + 'STOA_PACKAGED_DIR')
        {
            $saved[$name] = [Environment]::GetEnvironmentVariable($name);
        }
        try
        {
            foreach ($name in $signing.Keys)
            {
                SetEnvironment $name $signing[$name];
            }
            $env:STOA_PACKAGED_DIR = $packageDir;

            RunCommand 'npx' @(
                'electron-builder', '--dir', '--publish', 'never',
                '-c.mac.identity=null', "-c.directories.output=$packageDir"
            ) -QuietOnSuccess:$Quiet;
            RunPlaywright $playwrightArguments;
        }
        finally
        {
            foreach ($name in $saved.Keys)
            {
                SetEnvironment $name $saved[$name];
            }
            RemoveTemporaryDirectory $packageDir;
        }
    }

    # Runs npm in the copy of the example plugin. A failure names the command.
    function RunExampleCommand([string]$Directory, [string[]]$Arguments)
    {
        Push-Location $Directory;
        try
        {
            RunCommand 'npm' $Arguments -QuietOnSuccess:$Quiet;
        }
        catch
        {
            throw "The example plugin failed at 'npm $Arguments': $_";
        }
        finally
        {
            Pop-Location;
        }
    }

    # Builds the example plugin as a third party would, against the packed platform, and
    # tests the app with it. The copy is outside the repository, so that nothing in
    # node_modules here can stand in for something the example does not declare.
    function RunExampleTest()
    {
        $playwrightArguments = @('--config', 'tests/example/playwright.config.ts');
        if ($ListTests)
        {
            RunPlaywright $playwrightArguments;
            return;
        }

        $source = Join-Path 'examples' 'hello-plugin';
        $copy = Join-Path ([System.IO.Path]::GetTempPath()) "stoa-example-$([guid]::NewGuid())";
        $savedDir = [Environment]::GetEnvironmentVariable('STOA_EXAMPLE_DIR');
        try
        {
            # Shown as well as kept: when packing fails, the reason is in this output.
            RunCommand 'node' @('scripts/pack-plugin-api.mjs', '--version', '1.0.0') |
                Tee-Object -Variable packed |
                Out-Host;
            $tarball = $packed | Select-Object -Last 1;

            New-Item -ItemType Directory -Path $copy | Out-Null;
            # -Force includes the files whose names begin with a dot.
            Get-ChildItem $source -Force |
                Where-Object Name -NotIn @('node_modules', 'dist', '.stoa-build') |
                Copy-Item -Destination $copy -Recurse -Force;

            RunExampleCommand $copy @('install', $tarball);
            # Installing a tarball ignores the range that the example declares, and replaces it
            # with the tarball's path. With the range back, npm ls fails when it does not accept
            # the version installed.
            Copy-Item (Join-Path $source 'package.json') $copy -Force;
            RunExampleCommand $copy @('ls', '@stoa/plugin-api');

            RunExampleCommand $copy @('run', 'typecheck');
            RunExampleCommand $copy @('test');
            RunExampleCommand $copy @('run', 'build');

            $env:STOA_EXAMPLE_DIR = $copy;
            RunPlaywright $playwrightArguments;
        }
        finally
        {
            SetEnvironment 'STOA_EXAMPLE_DIR' $savedDir;
            RemoveTemporaryDirectory $copy;
        }
    }

    function RunTest()
    {
        # Unit tier: pure logic in node (vitest).
        if (ShouldRunKind 'Unit')
        {
            WriteHeader 'Testing — Unit (vitest)' -ForegroundColor Cyan;
            RunCommand 'npm' @('run', 'test:unit') -QuietOnSuccess:$Quiet;
        }

        # Component tier: Storybook stories run as tests in a headless Chromium.
        if (ShouldRunKind 'Component')
        {
            WriteHeader 'Testing — Component (Storybook stories)' -ForegroundColor Cyan;
            RunCommand 'npx' @('playwright', 'install', 'chromium') -QuietOnSuccess:$Quiet;
            RunCommand 'npm' @('run', 'test:component') -QuietOnSuccess:$Quiet;
        }

        # System tier: Playwright-bdd acceptance against the real Electron app.
        $systemProjects = @(GetSystemProject);
        if ($systemProjects)
        {
            WriteHeader 'Testing — System (Playwright acceptance)' -ForegroundColor Cyan;

            # Generate Playwright specs from the .feature files (playwright-bdd)
            # before running, so the Gherkin is the executable source of truth.
            RunCommand 'npx' @('bddgen') -QuietOnSuccess:$Quiet;

            # One run for all of them, so that no scenario runs twice.
            RunPlaywright @($systemProjects | ForEach-Object { "--project=$_" });
        }

        # Not a tier: a smoke test of the packaged app, unsigned.
        if (ShouldRunKind 'Packaged')
        {
            WriteHeader 'Testing — Packaged (electron-builder, unsigned)' -ForegroundColor Cyan;
            RunPackagedTest;
        }

        # Not a tier: a plugin project outside the repository, built and loaded.
        if (ShouldRunKind 'Example')
        {
            WriteHeader 'Testing — Example (plugin project outside the repository)' -ForegroundColor Cyan;
            RunExampleTest;
        }
    }

    function RunDev()
    {
        WriteHeader 'Running (electron-vite dev)' -ForegroundColor Cyan;
        $options = @();
        if ($Inspect)
        {
            $options += @('--inspect', '--sourcemap');
        }
        if ($pluginDirs)
        {
            # What follows this second -- goes to the app; the first one is npm's.
            $options += '--';
            $options += $pluginDirs | ForEach-Object { "--plugin-dir=$_" };
        }
        if ($options)
        {
            $options = @('--') + $options;
        }
        RunCommand 'npm' (@('run', 'dev') + $options);
    }

    # Runs the action with all its output on standard error. With -Quiet, writes that output
    # only if the action fails.
    function RunOnStandardError([scriptblock]$Action)
    {
        $onlyOnFailure = $Quiet;
        # Seen by what the action calls, which would write its own output to the host.
        $Quiet = [switch]$false;
        $kept = [System.Collections.Generic.List[string]]::new();
        try
        {
            & $Action *>&1 | ForEach-Object {
                if ($onlyOnFailure) { $kept.Add("$_") } else { [Console]::Error.WriteLine("$_") }
            }
        }
        catch
        {
            $kept | ForEach-Object { [Console]::Error.WriteLine($_) };
            throw;
        }
    }

    # Runs the built client, from the directory of the caller, which the paths in its
    # arguments are relative to. $LASTEXITCODE is then the exit code of the client.
    function RunCli()
    {
        # Electron's own script starts the binary on the standard streams of this process and
        # waits for it. PowerShell on Windows would not wait for a GUI executable.
        $a = @((Join-Path $PSScriptRoot 'node_modules/electron/cli.js'), (Join-Path $PSScriptRoot 'out/backend/cli.js'));
        if ($workspaceIsGiven)
        {
            # In front, as what follows a -- belongs to the app.
            $a += @('-w', $Workspace);
        }
        $a += $CliArguments;

        $environment = @{ ELECTRON_RUN_AS_NODE = '1'; STOA_APP_PATH = $PSScriptRoot };
        $saved = @{};
        foreach ($name in $environment.Keys)
        {
            $saved[$name] = [Environment]::GetEnvironmentVariable($name);
        }
        # An exit code other than 0 is an answer here, not a failure of the script.
        $PSNativeCommandUseErrorActionPreference = $false;
        Push-Location -LiteralPath $callerDirectory;
        try
        {
            foreach ($name in $environment.Keys)
            {
                SetEnvironment $name $environment[$name];
            }
            & 'node' @a;
        }
        finally
        {
            Pop-Location;
            foreach ($name in $saved.Keys)
            {
                SetEnvironment $name $saved[$name];
            }
        }
    }

    function RunStorybook()
    {
        if ($Static)
        {
            WriteHeader 'Building Storybook (static showcase)' -ForegroundColor Cyan;
            RunCommand 'npm' @('run', 'build-storybook') -QuietOnSuccess:$Quiet;
            return;
        }

        WriteHeader 'Running Storybook (component showcase)' -ForegroundColor Cyan;
        # storybook dev opens the browser at http://localhost:6006 by default.
        RunCommand 'npm' @('run', 'storybook');
    }

    function RunLint()
    {
        if ($Fix)
        {
            WriteHeader 'Linting (ESLint + Prettier + markdownlint + API reports + PSScriptAnalyzer, auto-fix)' -ForegroundColor Cyan;
            RunCommand 'npm' @('run', 'lint:fix') -QuietOnSuccess:$Quiet;
            RunCommand 'npm' @('run', 'format') -QuietOnSuccess:$Quiet;
            RunCommand 'npm' @('run', 'lint:md:fix') -QuietOnSuccess:$Quiet;
            # Again, so Prettier has the last word on what markdownlint rewrote.
            RunCommand 'npm' @('run', 'format') -QuietOnSuccess:$Quiet;
            RunCommand 'npm' @('run', 'lint:api:fix') -QuietOnSuccess:$Quiet;
            $psFiles = Get-ChildItem -Path . -Filter '*.ps1' -Recurse |
                Where-Object FullName -NotLike '*/node_modules/*';
            if ($psFiles)
            {
                RunCommand 'pwsh' (@('-NoProfile', '-File', './scripts/Format-Path.ps1') + @($psFiles.FullName)) -QuietOnSuccess:$Quiet;
            }
        }
        else
        {
            WriteHeader 'Linting (ESLint + Prettier + markdownlint + tsc + API reports + PSScriptAnalyzer)' -ForegroundColor Cyan;
            RunCommand 'npm' @('run', 'lint') -QuietOnSuccess:$Quiet;
            RunCommand 'npm' @('run', 'format:check') -QuietOnSuccess:$Quiet;
            RunCommand 'npm' @('run', 'lint:md') -QuietOnSuccess:$Quiet;
            RunCommand 'npm' @('run', 'typecheck') -QuietOnSuccess:$Quiet;
            RunCommand 'npm' @('run', 'lint:api') -QuietOnSuccess:$Quiet;
            $psFiles = Get-ChildItem -Path . -Filter '*.ps1' -Recurse |
                Where-Object FullName -NotLike '*/node_modules/*';
            $psaResults = if ($psFiles)
            {
                $psFiles | ForEach-Object { Invoke-ScriptAnalyzer -Path $_.FullName -Settings ./PSScriptAnalyzerSettings.psd1 -Severity Error, Warning }
            }
            else { @() };
            if ($psaResults)
            {
                $psaResults | Format-List;
                throw 'PSScriptAnalyzer found issues.';
            }
        }
    }

    Write-Verbose "Parameter set name: $($PSCmdlet.ParameterSetName)";
    switch ($PSCmdlet.ParameterSetName)
    {
        'Install'
        {
            RunInstall
        }

        'Build'
        {
            RunInstall -OnlyIfNotAlreadyInstalled
            RunBuild
        }

        'Test'
        {
            RunInstall -OnlyIfNotAlreadyInstalled
            # Only the System tier, the packaged app and the example need the built Electron app.
            if (@(GetSystemProject) -or (ShouldRunKind 'Packaged') -or (ShouldRunKind 'Example'))
            {
                RunBuild
            }
            RunTest
        }

        'Run'
        {
            RunInstall -OnlyIfNotAlreadyInstalled
            RunDev
        }

        'Cli'
        {
            RunOnStandardError {
                RunInstall -OnlyIfNotAlreadyInstalled
                RunBuild
            }
            RunCli
            exit $LASTEXITCODE;
        }

        'Lint'
        {
            RunInstall -OnlyIfNotAlreadyInstalled
            RunLint
        }

        'Storybook'
        {
            RunInstall -OnlyIfNotAlreadyInstalled
            RunStorybook
        }

        default { throw "Unknown parameter set: $($PSCmdlet.ParameterSetName)" }
    }
}
finally
{
    Pop-Location;
}
