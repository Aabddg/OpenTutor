#Requires -Version 5.1
<#
.SYNOPSIS
    Sync app/.env (canonical) to apps/api/.env for tools that still read the API cwd.
#>
$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$AppRoot = Split-Path -Parent $ScriptDir
$Source = Join-Path $AppRoot ".env"
$Target = Join-Path $AppRoot "apps\api\.env"

if (-not (Test-Path $Source)) {
    Write-Error "Missing canonical env file: $Source"
}

Copy-Item -Path $Source -Destination $Target -Force
Write-Host "Synced $Source -> $Target"
