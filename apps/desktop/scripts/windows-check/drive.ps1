# Starts a check build of Pairlens.exe and runs security-check.cjs against it.
#
# WebView2's own automation hooks (WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS and
# the AdditionalBrowserArguments policy key) never reached this app's browser
# process on the runner, so the workflow builds the check app with
# --remote-debugging-port appended to WEBVIEW2_ARGS instead. This only waits
# for that port and hands over.
param(
  [Parameter(Mandatory = $true)][string]$Exe,
  [Parameter(Mandatory = $true)][string]$OutDir
)
$ErrorActionPreference = 'Stop'
$port = 9222
$process = [IO.Path]::GetFileNameWithoutExtension($Exe)
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

function Stop-App {
  Stop-Process -Name $process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Seconds 3
  Stop-Process -Name msedgewebview2 -Force -ErrorAction SilentlyContinue
}

Start-Process -FilePath $Exe -PassThru `
  -RedirectStandardOutput (Join-Path $OutDir 'driven-stdout.txt') `
  -RedirectStandardError (Join-Path $OutDir 'driven-stderr.txt') | Out-Null

$cdp = $null
$deadline = (Get-Date).AddSeconds(60)
while (-not $cdp -and (Get-Date) -lt $deadline) {
  try {
    $cdp = Invoke-RestMethod -TimeoutSec 2 "http://127.0.0.1:$port/json/version"
  } catch {
    Start-Sleep -Milliseconds 500
  }
}

if (-not $cdp) {
  Write-Output "No CDP endpoint on $port. WebView2 browser process:"
  Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'" |
    Where-Object { $_.CommandLine -notmatch '--type=' } |
    ForEach-Object { Write-Output $_.CommandLine }
  Stop-App
  Get-Content (Join-Path $OutDir 'driven-stderr.txt') -ErrorAction SilentlyContinue
  exit 2
}
Write-Output "CDP up: $($cdp.Browser)"

node (Join-Path $PSScriptRoot 'security-check.cjs')
$code = $LASTEXITCODE
Stop-App
Get-Content (Join-Path $OutDir 'driven-stderr.txt') -ErrorAction SilentlyContinue
exit $code
