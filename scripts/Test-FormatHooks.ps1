<#
.SYNOPSIS
    Smoke test of the Claude Code formatting hooks.
.DESCRIPTION
    Writes probe files into the tree, runs the hooks on them and checks what was
    rewritten, what was left alone and how the hooks exited. Removes the probes
    and restores the stamp of the dirty-files hook afterwards.

    The dirty-files hook is given a scratch git index and ignore list, so that it
    sees the probes only and never touches other work in the tree.

    Exits 0 when every arm passes, 1 otherwise.
.EXAMPLE
    ./scripts/Test-FormatHooks.ps1
#>
[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
# Exit codes are what is being tested.
$PSNativeCommandUseErrorActionPreference = $false

$root = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$stamp = Join-Path $root 'node_modules/.cache/stoa/format-hook-stamp'
$scratch = Join-Path ([System.IO.Path]::GetTempPath()) "format-hooks-$PID"

$probes = @{
    Script = 'src/ZzHookProbe.ts'
    Markdown = 'docs/zz-hook-probe.md'
    Unfixable = 'docs/zz-hook-probe-heading.md'
    PowerShell = 'scripts/ZzHookProbe.ps1'
    Generated = 'platform/api/zz-hook-probe.md'
    PrettierIgnored = 'out/zz-hook-probe.ts'
    UnknownType = 'scripts/ZzHookProbe.unknown'
    DirtyFirst = 'src/ZzHookProbeDirty.ts'
    DirtyNewer = 'docs/zz-hook-probe-newer.md'
    DirtyOld = 'src/ZzHookProbeOld.ts'
    DirtyUnfixable = 'docs/zz-hook-probe-dirty.md'
}

# Prettier lays this out; only ESLint turns the 'let' into a 'const'.
$badScript = "export function zzHookProbe():number {let   a = 1; return a}`n"
$goodScript = "export function zzHookProbe(): number {`n  const a = 1`n  return a`n}`n"
$badMarkdown = "#   Title`n"
$goodMarkdown = "# Title`n"
$skippedHeading = "# Title`n`n### Skipped`n"

function Get-ProbePath([string]$Name)
{
    Join-Path $root $probes[$Name]
}

function Write-Probe([string]$Name, [string]$Content)
{
    $path = Get-ProbePath $Name
    New-Item -ItemType Directory -Path (Split-Path $path) -Force | Out-Null
    [System.IO.File]::WriteAllText($path, $Content)
}

function Read-Probe([string]$Name)
{
    [System.IO.File]::ReadAllText((Get-ProbePath $Name)).ReplaceLineEndings("`n")
}

# The content and write time, which both stay the same for a file left alone.
function Get-ProbeState([string]$Name)
{
    $path = Get-ProbePath $Name
    "$([System.IO.File]::GetLastWriteTimeUtc($path).Ticks) $([System.IO.File]::ReadAllText($path))"
}

function Assert-That([bool]$Condition, [string]$Reason)
{
    if (-not $Condition)
    {
        throw $Reason
    }
}

# Runs a hook the way Claude Code does, with the hook input on standard input.
function Invoke-Hook([string]$Name, [hashtable]$HookInput)
{
    $hook = Join-Path $root "scripts/claude-hooks/$Name.ps1"
    $output = $HookInput | ConvertTo-Json -Compress | pwsh -NoProfile -File $hook 2>&1
    [pscustomobject]@{ ExitCode = $LASTEXITCODE; Output = "$output" }
}

function Invoke-FileHook([string]$Name)
{
    Invoke-Hook 'Format-File' @{ tool_input = @{ file_path = Get-ProbePath $Name } }
}

function Assert-Success($Result, [string]$Arm)
{
    Assert-That ($Result.ExitCode -eq 0) "${Arm}: the hook exited $($Result.ExitCode): $($Result.Output)"
}

function Test-FileHook
{
    Write-Probe 'Script' $badScript
    Assert-Success (Invoke-FileHook 'Script') 'TypeScript'
    Assert-That ((Read-Probe 'Script') -ceq $goodScript) 'TypeScript: the file was not formatted'
    Write-Host 'ok TypeScript is formatted'

    $prose = (@('word') * 24) -join ' '
    Write-Probe 'Markdown' "$badMarkdown`nSee http://example.com for more.`n`n$prose`n"
    Assert-Success (Invoke-FileHook 'Markdown') 'Markdown'
    $lines = (Read-Probe 'Markdown').Split("`n")
    Assert-That ($lines[0] -ceq '# Title') 'Markdown: the heading was not repaired'
    Assert-That ($lines -ccontains 'See <http://example.com> for more.') 'Markdown: the bare URL was not repaired'
    Assert-That (-not ($lines | Where-Object Length -GT 80)) 'Markdown: the long line was not wrapped'
    Write-Host 'ok Markdown is repaired and wrapped'

    Write-Probe 'Unfixable' $skippedHeading
    $result = Invoke-FileHook 'Unfixable'
    Assert-That ($result.ExitCode -eq 2) "unfixable Markdown: the hook exited $($result.ExitCode), not 2"
    Assert-That ($result.Output -match 'MD001') "unfixable Markdown: MD001 is not named: $($result.Output)"
    Write-Host 'ok unfixable Markdown exits 2 and names the rule'

    Write-Probe 'PowerShell' "function Get-ZzHookProbe {`n  gci   .`n}`n"
    Assert-Success (Invoke-FileHook 'PowerShell') 'PowerShell'
    Assert-That ((Read-Probe 'PowerShell') -ceq "function Get-ZzHookProbe`n{`n    Get-ChildItem .`n}`n") 'PowerShell: the file was not formatted'
    Write-Host 'ok PowerShell is formatted'

    $untouched = [ordered]@{
        Generated = "#   Title`n`nhttp://example.com`n"
        PrettierIgnored = $badScript
        UnknownType = "x   y`n"
    }
    foreach ($name in $untouched.Keys)
    {
        Write-Probe $name $untouched[$name]
        $before = Get-ProbeState $name
        Assert-Success (Invoke-FileHook $name) $name
        Assert-That ((Get-ProbeState $name) -ceq $before) "${name}: $($probes[$name]) was rewritten"
        Write-Host "ok $($probes[$name]) is left alone"
    }
}

# A scratch index that takes every tracked file as unchanged, and an ignore list
# for every untracked file but the probes.
function Get-IsolatedGitEnvironment
{
    $index = Join-Path $scratch 'index'
    $ignore = Join-Path $scratch 'ignore'
    Set-Content -LiteralPath $ignore -Value '*', '!*/', '!ZzHookProbe*', '!zz-hook-probe*'

    $env:GIT_INDEX_FILE = $index
    try
    {
        git read-tree HEAD
        Assert-That ($LASTEXITCODE -eq 0) 'git read-tree failed'
        $tracked = @((@(git ls-files -z) -join "`n").Split([char]0, [System.StringSplitOptions]::RemoveEmptyEntries))
        for ($start = 0; $start -lt $tracked.Count; $start += 100)
        {
            git update-index --assume-unchanged -- @($tracked[$start..([Math]::Min($start + 99, $tracked.Count - 1))])
            Assert-That ($LASTEXITCODE -eq 0) 'git update-index failed'
        }
    }
    finally
    {
        $env:GIT_INDEX_FILE = $null
    }

    @{
        GIT_INDEX_FILE = $index
        GIT_CONFIG_COUNT = '1'
        GIT_CONFIG_KEY_0 = 'core.excludesFile'
        GIT_CONFIG_VALUE_0 = $ignore
    }
}

function Invoke-DirtyHook([hashtable]$Environment)
{
    $previous = @{}
    foreach ($name in $Environment.Keys)
    {
        $previous[$name] = [System.Environment]::GetEnvironmentVariable($name)
        [System.Environment]::SetEnvironmentVariable($name, $Environment[$name])
    }
    try
    {
        Invoke-Hook 'Format-DirtyFiles' @{}
    }
    finally
    {
        foreach ($name in $previous.Keys)
        {
            [System.Environment]::SetEnvironmentVariable($name, $previous[$name])
        }
    }
}

function Test-DirtyHook
{
    $git = Get-IsolatedGitEnvironment
    Remove-Item -LiteralPath $stamp -Force -ErrorAction Ignore

    Write-Probe 'DirtyFirst' $badScript
    Assert-Success (Invoke-DirtyHook $git) 'dirty, first run'
    Assert-That ((Read-Probe 'DirtyFirst') -ceq $goodScript) 'dirty, first run: the file was not formatted'
    Write-Host 'ok dirty file is formatted'

    Write-Probe 'DirtyOld' $badScript
    [System.IO.File]::SetLastWriteTimeUtc((Get-ProbePath 'DirtyOld'), [datetime]::UtcNow.AddHours(-1))
    Write-Probe 'DirtyNewer' $badMarkdown
    $old = Get-ProbeState 'DirtyOld'
    $first = Get-ProbeState 'DirtyFirst'
    Assert-Success (Invoke-DirtyHook $git) 'dirty, second run'
    Assert-That ((Read-Probe 'DirtyNewer') -ceq $goodMarkdown) 'dirty, second run: the newer file was not formatted'
    Write-Host 'ok file newer than the stamp is formatted'
    Assert-That ((Get-ProbeState 'DirtyOld') -ceq $old) 'dirty, second run: a file older than the stamp was rewritten'
    Assert-That ((Get-ProbeState 'DirtyFirst') -ceq $first) 'dirty, second run: an unchanged file was rewritten'
    Write-Host 'ok unchanged files are left alone'

    Write-Probe 'DirtyFirst' $badScript
    Assert-Success (Invoke-DirtyHook $git) 'dirty, re-touched'
    Assert-That ((Read-Probe 'DirtyFirst') -ceq $goodScript) 'dirty, re-touched: the file was not formatted again'
    Write-Host 'ok re-touched file is formatted again'

    Remove-Item -LiteralPath $stamp -Force
    Assert-Success (Invoke-DirtyHook $git) 'dirty, no stamp'
    Assert-That ((Read-Probe 'DirtyOld') -ceq $goodScript) 'dirty, no stamp: the old file was not formatted'
    Write-Host 'ok without a stamp every dirty file is formatted'

    # Rewritten by the run and still unfixable, so only the stamp's record of it
    # keeps the next run from reporting it again.
    Write-Probe 'DirtyUnfixable' "$badMarkdown`n### Skipped`n"
    $result = Invoke-DirtyHook $git
    Assert-That ($result.ExitCode -eq 2) "dirty, unfixable: the hook exited $($result.ExitCode), not 2"
    Assert-That ($result.Output -match 'MD001') "dirty, unfixable: MD001 is not named: $($result.Output)"
    Assert-Success (Invoke-DirtyHook $git) 'dirty, unfixable reported again'
    Write-Host 'ok unfixable dirty file is reported once'
}

$existing = @($probes.Values | Where-Object { Test-Path -LiteralPath (Join-Path $root $_) })
if ($existing)
{
    Write-Host "FAIL: refusing to start, probe files already exist: $($existing -join ', ')"
    exit 1
}
$outDirectory = Join-Path $root 'out'
$hadOutDirectory = Test-Path -LiteralPath $outDirectory
$stampBytes = $null
if (Test-Path -LiteralPath $stamp)
{
    $stampBytes = [System.IO.File]::ReadAllBytes($stamp)
    $stampTime = [System.IO.File]::GetLastWriteTimeUtc($stamp)
}

$exitCode = 0
Push-Location -LiteralPath $root
try
{
    New-Item -ItemType Directory -Path $scratch -Force | Out-Null
    Test-FileHook
    # The dirty-files hook would pick these up as well.
    $probes.Values | ForEach-Object { Remove-Item -LiteralPath (Join-Path $root $_) -Force -ErrorAction Ignore }
    Test-DirtyHook
}
catch
{
    Write-Host "FAIL: $("$_" -replace '\s*[\r\n]+\s*', ' ')"
    $exitCode = 1
}
finally
{
    Pop-Location
    # None of these existed at the start, so all are the test's own.
    $probes.Values | ForEach-Object { Remove-Item -LiteralPath (Join-Path $root $_) -Force -ErrorAction Ignore }
    if (-not $hadOutDirectory -and (Test-Path -LiteralPath $outDirectory) -and -not (Get-ChildItem -LiteralPath $outDirectory -Force))
    {
        Remove-Item -LiteralPath $outDirectory -Force
    }
    if ($null -eq $stampBytes)
    {
        Remove-Item -LiteralPath $stamp -Force -ErrorAction Ignore
    }
    else
    {
        New-Item -ItemType Directory -Path (Split-Path $stamp) -Force | Out-Null
        [System.IO.File]::WriteAllBytes($stamp, $stampBytes)
        [System.IO.File]::SetLastWriteTimeUtc($stamp, $stampTime)
    }
    Remove-Item -LiteralPath $scratch -Recurse -Force -ErrorAction Ignore
}
exit $exitCode
