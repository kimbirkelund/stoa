<#
.SYNOPSIS
    Formats and auto-fixes the given files with the repository's own tools.
.DESCRIPTION
    Every file goes through Prettier; scripts, Markdown and PowerShell files
    additionally through ESLint, markdownlint-cli2 and PSScriptAnalyzer. Missing
    paths, directories, paths outside the repository and gitignored files are
    skipped. A tool that is not installed is skipped too.

    Exits 0 when there was nothing to do or everything succeeded. Otherwise
    prints the output of the failing tools and exits 1.
.EXAMPLE
    ./scripts/Format-Path.ps1 src/backend/index.ts docs/testing.md
#>
[CmdletBinding()]
param(
    # Files to format, absolute or relative to the current directory.
    [Parameter(ValueFromRemainingArguments)]
    [string[]]$Path
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
# A failing tool is reported through its exit code, not as a terminating error.
$PSNativeCommandUseErrorActionPreference = $false

# Follows symbolic links in every segment, so a link pointing out of the
# repository is recognized as outside it.
function Resolve-RealPath([string]$FullPath)
{
    $parent = [System.IO.Path]::GetDirectoryName($FullPath)
    if (-not $parent)
    {
        return $FullPath
    }
    $current = Join-Path (Resolve-RealPath $parent) ([System.IO.Path]::GetFileName($FullPath))
    $item = Get-Item -LiteralPath $current -Force -ErrorAction SilentlyContinue
    if ($item -and $item.LinkType -in 'SymbolicLink', 'Junction')
    {
        $target = $item.ResolveLinkTarget($true)
        if ($target)
        {
            return Resolve-RealPath $target.FullName
        }
    }
    return $current
}

# Returns the path relative to the repository root, or nothing when the file
# must be left alone.
function Get-FormattablePath([string]$FullPath, [string]$Root)
{
    if (-not (Test-Path -LiteralPath $FullPath -PathType Leaf))
    {
        return
    }
    $relative = [System.IO.Path]::GetRelativePath($Root, (Resolve-RealPath $FullPath)).Replace('\', '/')
    if ([System.IO.Path]::IsPathRooted($relative) -or $relative -match '^(\.\.|\.git)(/|$)')
    {
        return
    }
    # The leading './' keeps names starting with '-', '!' or ':' from being read
    # as options, negations or pathspec magic.
    $relative = "./$relative"
    git check-ignore --quiet -- $relative
    if ($LASTEXITCODE -ne 0)
    {
        return $relative
    }
}

# Runs a tool from node_modules on the files, never downloading it.
function Invoke-NodeTool([string]$Name, [string[]]$Option, [string[]]$File)
{
    if (-not $File -or -not (Test-Path -LiteralPath "node_modules/.bin/$Name") -or
        -not (Get-Command npx -ErrorAction Ignore))
    {
        return
    }
    # In batches, to stay below the command line length limit on Windows.
    for ($start = 0; $start -lt $File.Count; $start += 50)
    {
        $batch = $File[$start..([Math]::Min($start + 49, $File.Count - 1))]
        $output = npx --no-install $Name @Option @batch 2>&1
        if ($LASTEXITCODE -ne 0)
        {
            $script:failures.Add("$Name failed:`n$($output | Out-String)".TrimEnd())
        }
    }
}

# Formats one PowerShell file, keeping its BOM, line endings and final newline,
# and writing it only when the content changes. A file with mixed line endings is
# written with the majority one throughout.
#
# Returns $false, having written nothing, when the file changed while it was
# worked on. What was found is then about old content and is to be dropped.
function Invoke-PowerShellFormatAttempt([string]$File, [string]$Settings, [System.Collections.Generic.List[string]]$Failure)
{
    $fullPath = Join-Path $PWD.ProviderPath $File
    $bytes = [System.IO.File]::ReadAllBytes($fullPath)
    $encoding = [System.Text.UTF8Encoding]::new($false, $true)
    $preambleLength = 0
    foreach ($candidate in [System.Text.UTF8Encoding]::new($true, $true),
        [System.Text.UnicodeEncoding]::new($false, $true, $true),
        [System.Text.UnicodeEncoding]::new($true, $true, $true))
    {
        $preamble = $candidate.GetPreamble()
        if ($bytes.Length -ge $preamble.Length -and
            [System.Linq.Enumerable]::SequenceEqual([byte[]]$bytes[0..($preamble.Length - 1)], $preamble))
        {
            $encoding = $candidate
            $preambleLength = $preamble.Length
            break
        }
    }
    $original = $encoding.GetString($bytes, $preambleLength, $bytes.Length - $preambleLength)
    if ([string]::IsNullOrWhiteSpace($original))
    {
        return $true
    }
    $crlfCount = [regex]::Matches($original, "`r`n").Count
    $lfCount = [regex]::Matches($original, "`n").Count - $crlfCount
    $newLine = if ($crlfCount -gt $lfCount) { "`r`n" } else { "`n" }
    $source = $original.ReplaceLineEndings("`n")

    # The analyzer rewrites files in its own way and reads brackets in a path as
    # wildcards, so it works on a copy.
    $scratch = Join-Path ([System.IO.Path]::GetTempPath()) ([System.IO.Path]::GetRandomFileName())
    $copy = Join-Path $scratch 'script.ps1'
    New-Item -ItemType Directory -Path $scratch | Out-Null
    try
    {
        $formatted = $source
        try
        {
            $formatted = Invoke-Formatter -ScriptDefinition $source -Settings $Settings
        }
        catch
        {
            $Failure.Add("Invoke-Formatter failed on ${File}: $_")
        }
        [System.IO.File]::WriteAllText($copy, $formatted, $encoding)
        # PSUseCorrectCasing makes -Fix throw or hang now and then. Invoke-Formatter
        # has already applied it, so the analyzer runs without it.
        $fixSettings = Import-PowerShellDataFile -LiteralPath $Settings
        $fixSettings.Rules.PSUseCorrectCasing.Enable = $false
        $findings = @(Invoke-ScriptAnalyzer -Path $copy -Settings $fixSettings -Fix)
        # A syntax error is reported whatever the severity filter says.
        $findings = @($findings | Where-Object Severity -In 'Error', 'Warning', 'ParseError')
        if ($findings)
        {
            $lines = $findings | ForEach-Object { "${File}:$($_.Line): $($_.RuleName): $($_.Message)" }
            $Failure.Add("PSScriptAnalyzer failed:`n$($lines -join "`n")")
        }
        $result = [System.IO.File]::ReadAllText($copy, $encoding).ReplaceLineEndings("`n").TrimEnd("`n")
        $result += $source.Substring($source.TrimEnd("`n").Length)
        # A parallel tool call may have changed or removed the file meanwhile.
        # Writing would undo that.
        if (-not [System.IO.File]::Exists($fullPath))
        {
            return $true
        }
        if (-not [System.Linq.Enumerable]::SequenceEqual($bytes, [System.IO.File]::ReadAllBytes($fullPath)))
        {
            return $false
        }
        if ($result -cne $source)
        {
            [System.IO.File]::WriteAllText($fullPath, $result.Replace("`n", $newLine), $encoding)
        }
        return $true
    }
    finally
    {
        Remove-Item -LiteralPath $scratch -Recurse -Force
    }
}

# Formats one PowerShell file, starting over when it changes underway.
function Format-PowerShellFile([string]$File, [string]$Settings)
{
    foreach ($attempt in 1..3)
    {
        $failure = [System.Collections.Generic.List[string]]::new()
        if (Invoke-PowerShellFormatAttempt $File $Settings $failure)
        {
            $script:failures.AddRange($failure)
            return
        }
    }
    $script:failures.Add("${File}: not formatted, it kept changing while being formatted.")
}

# Relative paths are the caller's, so resolve them before changing directory.
$fullPaths = @($Path | Where-Object { $_ } | ForEach-Object {
        [System.IO.Path]::GetFullPath($PSCmdlet.SessionState.Path.GetUnresolvedProviderPathFromPSPath($_))
    })
$script:failures = [System.Collections.Generic.List[string]]::new()

$repositoryRoot = git -C $PSScriptRoot rev-parse --show-toplevel
if ($LASTEXITCODE -ne 0 -or -not $repositoryRoot)
{
    throw "Cannot find the repository root of $PSScriptRoot."
}
Push-Location -LiteralPath $repositoryRoot
try
{
    $root = Resolve-RealPath $PWD.ProviderPath
    $files = @($fullPaths | ForEach-Object { Get-FormattablePath $_ $root } | Select-Object -Unique)
    $scripts = @($files | Where-Object { [System.IO.Path]::GetExtension($_) -in '.ts', '.tsx', '.js', '.mjs', '.cjs' })
    $markdown = @($files | Where-Object { [System.IO.Path]::GetExtension($_) -eq '.md' })
    $powerShell = @($files | Where-Object { [System.IO.Path]::GetExtension($_) -eq '.ps1' })

    Invoke-NodeTool 'prettier' @('--write', '--ignore-unknown', '--log-level', 'warn') $files
    Invoke-NodeTool 'eslint' @('--fix', '--no-warn-ignored') $scripts
    # ':' makes markdownlint-cli2 take a path literally, not as a glob.
    Invoke-NodeTool 'markdownlint-cli2' @('--fix') @($markdown | ForEach-Object { ":$_" })
    # Again, so Prettier has the last word on what markdownlint rewrote.
    Invoke-NodeTool 'prettier' @('--write', '--log-level', 'warn') $markdown

    if ($powerShell -and (Get-Command Invoke-Formatter, Invoke-ScriptAnalyzer -ErrorAction Ignore).Count -eq 2)
    {
        $settings = Join-Path $PWD.ProviderPath 'PSScriptAnalyzerSettings.psd1'
        foreach ($file in $powerShell)
        {
            # One file that cannot be processed must not hide the other findings.
            try
            {
                Format-PowerShellFile $file $settings
            }
            catch
            {
                $script:failures.Add("${file}: $_")
            }
        }
    }
}
finally
{
    Pop-Location
}

if ($script:failures.Count)
{
    $script:failures -join "`n`n" | Write-Output
    exit 1
}
exit 0
