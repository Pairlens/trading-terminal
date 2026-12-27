// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, test } from 'bun:test'

const root = readFileSync(
  resolve(import.meta.dir, '../../routes/__root.tsx'),
  'utf8',
)

/**
 * `desktop-menu` and `menu-shortcuts` share the menu model. Imported side by
 * side, WebKit handed the second one a menu model that had not run yet, and
 * Ctrl+N and Ctrl+Q did nothing on Linux (up to 0.13.0). No unit test can see
 * that: it takes the built app in WebKit. So this reads the source.
 */
describe('the menu of the desktop app', () => {
  test('each system asks for its own menu and for no other', () => {
    const choice =
      /if \(isMacDesktop\) \{([^}]*)\} else \{([^}]*)\}/.exec(root) ?? []
    expect(choice[1]).toContain("import('@/lib/desktop-menu')")
    expect(choice[2]).toContain("import('@/lib/menu-shortcuts')")
  })

  test('nobody else asks for them at the start', () => {
    expect(root.match(/import\('@\/lib\/desktop-menu'\)/g)).toHaveLength(1)
    expect(root.match(/import\('@\/lib\/menu-shortcuts'\)/g)).toHaveLength(1)
  })
})
