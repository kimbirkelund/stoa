<#
.SYNOPSIS
    Claude Code PostToolUse hook that formats files a shell command changed.
.DESCRIPTION
    Passes every dirty or untracked file modified since the previous run started
    to Format-Path.ps1; without a previous run, all of them. The files that run
    itself left behind are skipped until they change again. Standard input is not
    read. Exits 0 when there is nothing to do. Exits 2 with the message on
    standard error when formatting fails, which is the only exit code that shows
    it to Claude.
#>
[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
# A failing git call must end in exit 2 like any other error.
$PSNativeCommandUseErrorActionPreference = $true

# Runs git and splits its NUL-separated output.
function Get-GitEntry([string[]]$Argument)
{
    (@(git @Argument) -join "`n").Split([char]0, [System.StringSplitOptions]::RemoveEmptyEntries)
}

# The dirty and untracked files, relative to the repository root.
function Get-DirtyFile
{
    $entries = @(Get-GitEntry '--no-optional-locks', 'status', '--porcelain', '-z', '--untracked-files=normal')
    for ($index = 0; $index -lt $entries.Count; $index++)
    {
        $status = $entries[$index].Substring(0, 2)
        $path = $entries[$index].Substring(3)
        # A rename or copy is followed by the old path, which no longer counts.
        if ($status -match '[RC]')
        {
            $index++
        }
        # Deleted and unmerged files are left alone.
        if ($status -match '[DU]' -or $status -eq 'AA')
        {
            continue
        }
        if ($status -eq '??' -and $path.EndsWith('/'))
        {
            Get-GitEntry '--literal-pathspecs', 'ls-files', '--others', '--exclude-standard', '-z', '--', $path
            continue
        }
        $path
    }
}

# The write times, by path, of the files as an earlier run left them. The stamp
# is only a cache, so one that cannot be read holds none.
function Read-StampEntry([string]$Stamp)
{
    $entries = [System.Collections.Generic.Dictionary[string, long]]::new([System.StringComparer]::Ordinal)
    try
    {
        $recorded = (Get-Content -LiteralPath $Stamp -Raw | ConvertFrom-Json -AsHashtable).files
        foreach ($key in $recorded.Keys)
        {
            $entries[$key] = $recorded[$key]
        }
    }
    catch
    {
        $entries.Clear()
    }
    return $entries
}

# Replaces the stamp in one step, dated when the run started. A concurrent run
# may win; the only cost is that a file is formatted once more.
function Write-Stamp([string]$Stamp, [datetime]$Started, $Entry)
{
    $temporary = "$Stamp.$PID"
    try
    {
        New-Item -ItemType Directory -Path (Split-Path $Stamp) -Force | Out-Null
        [System.IO.File]::WriteAllText($temporary, (@{ files = $Entry } | ConvertTo-Json -Compress))
        [System.IO.File]::SetLastWriteTimeUtc($temporary, $Started)
        [System.IO.File]::Move($temporary, $Stamp, $true)
    }
    catch [System.IO.IOException], [System.UnauthorizedAccessException]
    {
        Remove-Item -LiteralPath $temporary -Force -ErrorAction SilentlyContinue
    }
}

try
{
    # git writes paths as UTF-8, whatever the console code page is.
    [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)

    $root = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
    if (-not (Test-Path -LiteralPath (Join-Path $root 'node_modules')))
    {
        exit 0
    }
    Set-Location -LiteralPath $root

    $stamp = Join-Path $root 'node_modules/.cache/stoa/format-hook-stamp'
    $since = if ([System.IO.File]::Exists($stamp))
    {
        [System.IO.File]::GetLastWriteTimeUtc($stamp)
    }
    else
    {
        [datetime]::MinValue
    }

    # Taken before git looks, so that a file written during this run is newer
    # than the stamp.
    $started = [datetime]::UtcNow
    $files = @(Get-DirtyFile | ForEach-Object { Join-Path $root $_ } | Where-Object {
            [System.IO.File]::Exists($_) -and [System.IO.File]::GetLastWriteTimeUtc($_) -gt $since
        })
    if (-not $files)
    {
        exit 0
    }
    $entries = Read-StampEntry $stamp
    $files = @($files | Where-Object {
            -not $entries.ContainsKey($_) -or
            $entries[$_] -ne [System.IO.File]::GetLastWriteTimeUtc($_).Ticks
        })
    if (-not $files)
    {
        exit 0
    }

    try
    {
        $output = & (Join-Path $PSScriptRoot '../Format-Path.ps1') -Path $files
    }
    finally
    {
        # Also after a failure, so that it is reported once and not after every
        # later command.
        foreach ($file in $files)
        {
            if ([System.IO.File]::Exists($file))
            {
                $entries[$file] = [System.IO.File]::GetLastWriteTimeUtc($file).Ticks
            }
        }
        # Older entries are covered by the date of the stamp.
        foreach ($key in @($entries.Keys))
        {
            if ($entries[$key] -le $started.Ticks)
            {
                $entries.Remove($key) | Out-Null
            }
        }
        Write-Stamp $stamp $started $entries
    }
    if ($LASTEXITCODE -ne 0)
    {
        [Console]::Error.WriteLine($output -join "`n")
        exit 2
    }
    exit 0
}
catch
{
    [Console]::Error.WriteLine("Format-DirtyFiles hook failed: $_")
    exit 2
}
