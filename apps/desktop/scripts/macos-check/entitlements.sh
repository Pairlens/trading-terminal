#!/usr/bin/env bash
# Copyright (c) 2026 Juan Ignacio Molina Estrada
# SPDX-License-Identifier: FSL-1.1-Apache-2.0
# Fails unless a built Pairlens.app is signed with what macOS asks for before it
# opens the keychain that holds the user's saved keys.
#
#   entitlements.sh <folder with Pairlens.app or Pairlens.app.tar.gz>
set -euo pipefail

folder="$1"
app="$folder/Pairlens.app"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

if [ ! -d "$app" ]; then
  tar -xzf "$folder/Pairlens.app.tar.gz" -C "$work"
  app="$work/Pairlens.app"
fi

codesign --verify --strict "$app"
test -f "$app/Contents/embedded.provisionprofile" ||
  { echo 'No provisioning profile inside the app'; exit 1; }
codesign -d --entitlements "$work/entitlements.plist" --xml "$app"

# The group in Entitlements.plist is the one saved keys belong to. A different
# one is as good as none: the app would start with every key missing.
wanted="$(/usr/libexec/PlistBuddy -c 'Print :keychain-access-groups:0' \
  "$(dirname "$0")/../../src-tauri/Entitlements.plist")"
signed="$(/usr/libexec/PlistBuddy -c 'Print :keychain-access-groups:0' "$work/entitlements.plist")"
if [ "$signed" != "$wanted" ]; then
  echo "Signed for '$signed' and not for '$wanted'"
  exit 1
fi
echo "ENTITLEMENTS OK: $signed"
