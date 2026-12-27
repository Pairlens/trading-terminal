// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The whole terminal hangs under one component, so whatever that component
 * reads renders the whole terminal when it changes. It used to read the
 * address, the account and four open windows, and opening another pair drew
 * everything four times over.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'bun:test'

import { sectionOfPath } from '../active-section'

const SRC = join(import.meta.dir, '../../..')
const read = (path: string) => readFileSync(join(SRC, path), 'utf8')

/** The hooks a component calls, by name. */
function hooksOf(source: string, component: string): Array<string> {
  const start = source.indexOf(`function ${component}(`)
  expect(start).toBeGreaterThan(-1)
  const end = source.indexOf('\n}\n', start)
  const body = source.slice(start, end).replace(/\/\/.*$/gm, '')
  return [...new Set(body.match(/\buse[A-Z]\w*(?=[(<])/g) ?? [])].sort()
}

describe('what the shell renders for', () => {
  test('the layout reads nothing that changes while somebody trades', () => {
    expect(hooksOf(read('routes/_terminal.tsx'), 'TerminalLayout')).toEqual([
      'useEffect',
      'usePerformanceModeState',
      'useViewportMode',
    ])
  })

  test('neither does the frame of the desktop', () => {
    expect(
      hooksOf(read('components/chrome/desktop-shell.tsx'), 'DesktopShell'),
    ).toEqual(['useAssistantPlacement', 'useNeedsTitlebar', 'useTranslation'])
  })

  test('the rail follows the section, not the pair', () => {
    const rail = hooksOf(
      read('components/chrome/terminal-rail.tsx'),
      'TerminalRail',
    )
    expect(rail).toContain('useActiveSection')
    expect(rail).not.toContain('useRecentPairs')
    expect(rail).not.toContain('useTradedClass')
  })
})

describe('sectionOfPath', () => {
  test('names the section of every page', () => {
    expect(
      Object.fromEntries(
        [
          '/',
          '/spot/okx/BTC-USDT',
          '/perp/kucoinfutures/BTC-USDT-USDT',
          '/pair/BTC-USDT',
          '/notifications',
          '/workflows',
          '/indicators',
          '/research',
          '/bots',
          '/accounts',
          '/plugins',
          '/workspace-store',
          '/workspace/abc',
        ].map((path) => [path, sectionOfPath(path)]),
      ),
    ).toEqual({
      '/': 'pairs',
      '/spot/okx/BTC-USDT': 'charts',
      '/perp/kucoinfutures/BTC-USDT-USDT': 'charts',
      '/pair/BTC-USDT': 'charts',
      '/notifications': 'notifications',
      '/workflows': 'workflows',
      '/indicators': 'indicators',
      '/research': 'research',
      '/bots': 'bots',
      '/accounts': 'accounts',
      '/plugins': 'plugins',
      '/workspace-store': 'workspace-store',
      '/workspace/abc': 'workspaces',
    })
  })
})
