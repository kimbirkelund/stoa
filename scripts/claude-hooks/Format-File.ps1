<#
.SYNOPSIS
    Claude Code PostToolUse hook that formats the file an edit named.
.DESCRIPTION
    Reads the hook input from standard input and passes tool_input.file_path to
    Format-Path.ps1. Exits 0 when there is nothing to do. Exits 2 with the
    message on standard error when formatting fails, which is the only exit code
    that shows it to Claude.
#>
[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

try
{
    $utf8 = [System.Text.UTF8Encoding]::new($false)
    [Console]::InputEncoding = $utf8
    [Console]::OutputEncoding = $utf8

    try
    {
        $file = ([Console]::In.ReadToEnd() | ConvertFrom-Json).tool_input.file_path
    }
    catch
    {
        # Empty or malformed input names no file.
        exit 0
    }
    if (-not $file)
    {
        exit 0
    }

    $output = & (Join-Path $PSScriptRoot '../Format-Path.ps1') -Path $file
    if ($LASTEXITCODE -ne 0)
    {
        [Console]::Error.WriteLine($output -join "`n")
        exit 2
    }
    exit 0
}
catch
{
    [Console]::Error.WriteLine("Format-File hook failed: $_")
    exit 2
}
