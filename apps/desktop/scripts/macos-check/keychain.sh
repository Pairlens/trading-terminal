#!/usr/bin/env bash
# Copyright (c) 2026 Juan Ignacio Molina Estrada
# SPDX-License-Identifier: FSL-1.1-Apache-2.0
# Runs src-tauri/src/credentials.rs on this Mac's real keychains.
#
#   APPLE_SIGNING_IDENTITY="Developer ID Application: <name> (<team>)" keychain.sh
#
# CI cannot do this: macOS decides who may read an item from the app's
# signature, so it takes the Developer ID certificate. The same code runs as an
# unsigned build, as a signed app, and as the next version of that app. The
# keys are made up, they use the debug builds' own service, and every step
# forbids macOS to show a prompt, so a prompt is a failure and not a question.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
crate="$here/../../src-tauri"
identity="${APPLE_SIGNING_IDENTITY:?set it to the Developer ID Application identity}"
work="$(mktemp -d)"
cd "$crate"

# tauri::generate_context! wants a web bundle to exist, not to work.
web=../../terminal/dist/client
if [ ! -f "$web/index.html" ]; then
  mkdir -p "$web"
  echo '<!doctype html><title>keychain check</title>' >"$web/index.html"
fi

cargo test --lib --no-run --ignore-rust-version 2>&1 | tee "$work/build.log"
unsigned="$(sed -n 's/.*Executable.*(\(.*\))$/\1/p' "$work/build.log" | tail -1)"
[ -x "$unsigned" ] || { echo 'No test binary was built'; exit 1; }

# app <version>: the test binary as Pairlens.app, signed the way a release is.
app() {
  local contents="$work/$1/Pairlens.app/Contents"
  mkdir -p "$contents/MacOS"
  cp "$unsigned" "$contents/MacOS/Pairlens"
  cp Pairlens_DevID.provisionprofile "$contents/embedded.provisionprofile"
  plutil -create xml1 "$contents/Info.plist"
  plutil -insert CFBundleIdentifier -string finance.pairlens.desktop "$contents/Info.plist"
  plutil -insert CFBundleExecutable -string Pairlens "$contents/Info.plist"
  plutil -insert CFBundlePackageType -string APPL "$contents/Info.plist"
  plutil -insert CFBundleShortVersionString -string "$1" "$contents/Info.plist"
  codesign --force --options runtime --timestamp=none \
    --entitlements Entitlements.plist --sign "$identity" "$work/$1/Pairlens.app"
}

# step <binary> <test>: a filter that matches nothing also exits 0, so the
# count is part of the check.
step() {
  echo "== $2"
  "$1" --ignored --nocapture "credentials::on_a_mac::$2" | tee "$work/step.log"
  grep -q '^test result: ok. 1 passed' "$work/step.log"
}

clean() {
  for key in selftest:ours selftest:strangers; do
    # Deletes without reading. Not found is the good answer.
    security delete-generic-password -s finance.pairlens.desktop.dev -a "$key" >/dev/null 2>&1 || true
  done
  rm -rf "$work"
}
trap clean EXIT

app 1.0.0
app 1.0.1
step "$unsigned" step_1
step "$work/1.0.0/Pairlens.app/Contents/MacOS/Pairlens" step_2
step "$unsigned" step_3
step "$work/1.0.1/Pairlens.app/Contents/MacOS/Pairlens" step_4
echo 'KEYCHAIN OK'
