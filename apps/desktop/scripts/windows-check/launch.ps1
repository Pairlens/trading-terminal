# Starts Pairlens.exe the way a user does (no automation flags), waits, and
# reports whether a visible main window came up. Leaves its window list,
# screenshot and stderr in -OutDir. Exits 1 when the app died or showed no
# main window, which is how v0.2.0 to v0.8.0 failed on every Windows machine.
param(
  [Parameter(Mandatory = $true)][string]$Exe,
  [Parameter(Mandatory = $true)][string]$OutDir,
  [string]$Name = 'plain',
  [int]$WaitSeconds = 35
)
$ErrorActionPreference = 'Stop'
$win = Join-Path $PSScriptRoot 'win.ps1'
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

$app = Start-Process -FilePath $Exe -PassThru `
  -RedirectStandardOutput (Join-Path $OutDir "$Name-stdout.txt") `
  -RedirectStandardError (Join-Path $OutDir "$Name-stderr.txt")
Start-Sleep -Seconds $WaitSeconds

$windows = & $win windows Pairlens
$windows | Out-File -Encoding utf8 (Join-Path $OutDir "$Name-windows.json")
& $win screenshot (Join-Path $OutDir "$Name-launch.png") | Out-Null
$exited = $app.HasExited

Stop-Process -Name Pairlens -Force -ErrorAction SilentlyContinue
Start-Sleep -Seconds 3
# The WebView2 browser process outlives its host for a moment; the next
# launch must start a fresh one.
Stop-Process -Name msedgewebview2 -Force -ErrorAction SilentlyContinue
Start-Sleep -Seconds 2

$main = @($windows | ConvertFrom-Json | Where-Object {
    $_.visible -and $_.title -eq 'Pairlens' -and $_.client[0] -ge 700
  })
Write-Output "Exited on its own: $exited"
Write-Output "Windows: $windows"
$stderr = Get-Content (Join-Path $OutDir "$Name-stderr.txt") -Raw -ErrorAction SilentlyContinue
if ($stderr) {
  Write-Output 'stderr:'
  Write-Output $stderr
}
if ($exited -or $main.Count -eq 0) {
  Write-Output "LAUNCH FAILED: no visible main window after $WaitSeconds s"
  exit 1
}
Write-Output 'LAUNCH OK: main window visible'
