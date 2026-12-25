#!/usr/bin/env bash
# Copyright (c) 2026 Juan Ignacio Molina Estrada
# SPDX-License-Identifier: FSL-1.1-Apache-2.0
# Opens Pairlens.app the way a user does, waits, and reports whether its main
# window came up. The Mac half of ../windows-check/launch.ps1.
#
#   launch.sh <Pairlens.app> <out folder>
set -euo pipefail

app="$1"
out="$2"
here="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$out"

open -n "$app"
sleep 35

# 2 is this script's own failure. It says nothing about the app.
windows="$(swift "$here/windows.swift" Pairlens)" || exit 2
# A runner may refuse the picture. The windows are the check.
screencapture -x "$out/mac-launch.png" || true
running=no
if pgrep -x Pairlens >/dev/null; then running=yes; fi
pkill -x Pairlens || true

echo "Still running: $running"
echo "Windows: ${windows:-none}"
# The splash screen is smaller than this.
if ! awk -Fx '$1 >= 700 { found = 1 } END { exit !found }' <<<"$windows"; then
  echo 'LAUNCH FAILED: no main window after 35 s'
  exit 1
fi
echo 'LAUNCH OK: main window visible'
