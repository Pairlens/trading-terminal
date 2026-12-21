# Starts Pairlens.exe with WebView2 remote debugging on 127.0.0.1:9222 and
# runs security-check.cjs against it.
#
# WebView2 appends extra browser arguments from WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS
# or, when no WEBVIEW2_* variable is set, from the per-app policy key
# HKCU\Software\Policies\Microsoft\Edge\WebView2\AdditionalBrowserArguments.
# Both are tried, in that order, and the run says which one took.
param(
  [Parameter(Mandatory = $true)][string]$Exe,
  [Parameter(Mandatory = $true)][string]$OutDir
)
$ErrorActionPreference = 'Stop'
$port = 9222
$flag = "--remote-debugging-port=$port"
$exeName = Split-Path $Exe -Leaf
$policyKey = 'HKCU:\Software\Policies\Microsoft\Edge\WebView2\AdditionalBrowserArguments'
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

function Wait-Cdp([int]$Seconds) {
  $deadline = (Get-Date).AddSeconds($Seconds)
  while ((Get-Date) -lt $deadline) {
    try {
      $version = Invoke-RestMethod -TimeoutSec 2 "http://127.0.0.1:$port/json/version"
      return $version
    } catch {
      Start-Sleep -Milliseconds 500
    }
  }
  return $null
}

function Show-Diagnostics([string]$Label) {
  Write-Output "--- $Label"
  Get-Process -Name ($exeName -replace '\.exe$', '') -ErrorAction SilentlyContinue |
    ForEach-Object { Write-Output "app pid $($_.Id), exited: $($_.HasExited)" }
  Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'" |
    Where-Object { $_.CommandLine -notmatch '--type=' } |
    ForEach-Object { Write-Output "browser: $($_.CommandLine)" }
  netstat -ano | Select-String ":$port " | ForEach-Object { Write-Output "netstat: $_" }
}

function Stop-App {
  Stop-Process -Name ($exeName -replace '\.exe$', '') -Force -ErrorAction SilentlyContinue
  Start-Sleep -Seconds 3
  Stop-Process -Name msedgewebview2 -Force -ErrorAction SilentlyContinue
  Start-Sleep -Seconds 2
}

function Start-App([string]$Name) {
  Start-Process -FilePath $Exe -PassThru `
    -RedirectStandardOutput (Join-Path $OutDir "$Name-stdout.txt") `
    -RedirectStandardError (Join-Path $OutDir "$Name-stderr.txt") | Out-Null
}

# 1. Environment variable.
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = $flag
Start-App 'driven-env'
$cdp = Wait-Cdp 45
Show-Diagnostics 'environment variable'
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = $null
Remove-Item Env:\WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS -ErrorAction SilentlyContinue

# 2. Per-app policy key.
if (-not $cdp) {
  Stop-App
  New-Item -Force -Path $policyKey | Out-Null
  New-ItemProperty -Force -Path $policyKey -Name $exeName -Value $flag -PropertyType String | Out-Null
  Start-App 'driven-policy'
  $cdp = Wait-Cdp 45
  Show-Diagnostics 'policy key'
}

if (-not $cdp) {
  Stop-App
  Write-Output 'No CDP endpoint by either route'
  exit 2
}
Write-Output "CDP up: $($cdp.Browser)"

node (Join-Path $PSScriptRoot 'security-check.cjs')
$code = $LASTEXITCODE
Stop-App
Remove-Item -Force -Path $policyKey -ErrorAction SilentlyContinue
foreach ($file in Get-ChildItem (Join-Path $OutDir 'driven-*-stderr.txt')) {
  $text = Get-Content $file -Raw
  if ($text) {
    Write-Output "--- $($file.Name)"
    Write-Output $text
  }
}
exit $code
