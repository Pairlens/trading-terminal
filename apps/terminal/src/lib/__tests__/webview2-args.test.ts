// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * On Windows every webview of the desktop app must be created with the same
 * WebView2 arguments, or WebView2 refuses it (HRESULT 0x8007139F). From
 * v0.2.0 to v0.8.0 the splash screen was built by Tauri from tauri.conf.json
 * with default arguments, the main window with ours, and no Windows machine
 * ever saw a window (v0.2.0 hung invisible; v0.7.0 and v0.8.0 panicked).
 * Nobody on the team runs Windows and CI
 * only builds the desktop crate on Linux, so these source checks are what
 * stands between a new window and the same crash.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'bun:test'

import { WEBVIEW2_BROWSER_ARGS } from '../webview2-args'

const REPO = join(import.meta.dir, '..', '..', '..', '..', '..')
const TAURI_SRC = join(REPO, 'apps', 'desktop', 'src-tauri', 'src')
const TAURI_CONF = join(REPO, 'apps', 'desktop', 'src-tauri', 'tauri.conf.json')
const TERMINAL_SRC = join(REPO, 'apps', 'terminal', 'src')

function count(text: string, pattern: RegExp): number {
  return text.match(new RegExp(pattern.source, 'g'))?.length ?? 0
}

function walk(dir: string): Array<string> {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (name === 'node_modules' || name === '__tests__') return []
    if (statSync(path).isDirectory()) return walk(path)
    return /\.(ts|tsx)$/.test(name) ? [path] : []
  })
}

describe('WebView2 arguments', () => {
  test('the terminal copy matches WEBVIEW2_ARGS in lib.rs', () => {
    const lib = readFileSync(join(TAURI_SRC, 'lib.rs'), 'utf8')
    const match = lib.match(/const WEBVIEW2_ARGS: &str = "([^"]+)";/)
    expect(match?.[1]).toBe(WEBVIEW2_BROWSER_ARGS)
  })

  test('every window Rust builds passes them', () => {
    for (const name of readdirSync(TAURI_SRC).filter((f) =>
      f.endsWith('.rs'),
    )) {
      const text = readFileSync(join(TAURI_SRC, name), 'utf8')
      const builders = count(
        text,
        /\bWebview(?:Window)?Builder::(?:new|from_config)\(/,
      )
      const withArgs = count(
        text,
        /\.additional_browser_args\((?:crate::)?WEBVIEW2_ARGS\)/,
      )
      expect({ file: name, withArgs }).toEqual({
        file: name,
        withArgs: builders,
      })
    }
  })

  test('tauri.conf.json leaves window creation to Rust', () => {
    // A window Tauri creates from the config gets Tauri's default arguments.
    const conf = JSON.parse(readFileSync(TAURI_CONF, 'utf8')) as {
      app: { windows?: Array<{ label: string; create?: boolean }> }
    }
    for (const window of conf.app.windows ?? []) {
      expect({ label: window.label, create: window.create }).toEqual({
        label: window.label,
        create: false,
      })
    }
  })

  test('every webview created from JS passes them', () => {
    for (const path of walk(TERMINAL_SRC)) {
      const text = readFileSync(path, 'utf8')
      const webviews = count(text, /new Webview(?:Window)?\(/)
      if (webviews === 0) continue
      const withArgs = count(
        text,
        /additionalBrowserArgs: WEBVIEW2_BROWSER_ARGS/,
      )
      expect({ path, withArgs }).toEqual({ path, withArgs: webviews })
    }
  })
})
