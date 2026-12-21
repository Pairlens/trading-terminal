// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0

/**
 * The WebView2 command-line switches every webview of the desktop app is
 * created with on Windows. A copy of `WEBVIEW2_ARGS` in
 * `apps/desktop/src-tauri/src/lib.rs`, which explains each switch; the two
 * are kept equal by `__tests__/webview2-args.test.ts`.
 *
 * WebView2 runs one browser process per user data folder and refuses to
 * create a webview whose arguments differ from the ones that process started
 * with (HRESULT 0x8007139F). So a webview created from JS, like the web pane's
 * child webview, has to pass the same string as every window Rust builds.
 * macOS and Linux ignore it.
 */
export const WEBVIEW2_BROWSER_ARGS =
  '--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows'
