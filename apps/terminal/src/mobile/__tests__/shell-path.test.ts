// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The phone's route sync must let go of pages that live outside the shell.
 *
 * The shipped defect: on a phone, the Get started card's Welcome tour and Sign
 * in rows did nothing. The router published `/onboarding` while the shell was
 * still mounted, `useMobileRouteSync` took it for a stray terminal path and
 * re-asserted the chart, and the navigation was cancelled before it drew.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'bun:test'
import {
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router'

import { SHELL_LAYOUT_ROUTE_ID, isShellPath } from '../lib/shell-path'

/** The same shape as `routes/`: one pathless layout, standalone siblings. */
function buildRouter() {
  const root = createRootRoute()
  const terminal = createRoute({ getParentRoute: () => root, id: '_terminal' })
  const tree = root.addChildren([
    terminal.addChildren([
      createRoute({ getParentRoute: () => terminal, path: '/' }),
      createRoute({ getParentRoute: () => terminal, path: 'accounts' }),
      createRoute({ getParentRoute: () => terminal, path: 'notifications' }),
      createRoute({ getParentRoute: () => terminal, path: '$cls/$market/$id' }),
    ]),
    createRoute({ getParentRoute: () => root, path: 'onboarding' }),
    createRoute({ getParentRoute: () => root, path: 'sign-in' }),
    createRoute({ getParentRoute: () => root, path: 'checkout/success' }),
  ])
  return createRouter({ routeTree: tree })
}

describe('isShellPath', () => {
  const router = buildRouter()

  test('every terminal path is the shell', () => {
    for (const path of [
      '/',
      '/accounts',
      '/notifications',
      '/spot/okx/BTC-USDT',
    ]) {
      expect(isShellPath(router, path)).toBe(true)
    }
  })

  test('the standalone pages are not, so the sync leaves them alone', () => {
    for (const path of ['/onboarding', '/sign-in', '/checkout/success']) {
      expect(isShellPath(router, path)).toBe(false)
    }
  })

  test('the id it looks for is the real layout file', () => {
    const layout = readFileSync(
      join(import.meta.dir, '../../routes/_terminal.tsx'),
      'utf8',
    )
    expect(layout).toContain(`createFileRoute('${SHELL_LAYOUT_ROUTE_ID}')`)
  })

  test('the route sync asks before it touches the address', () => {
    const source = readFileSync(
      join(import.meta.dir, '../use-mobile-route-sync.ts'),
      'utf8',
    )
    const effect = source.indexOf('useEffect(() => {')
    const guard = source.indexOf('if (!isShellPath(router, pathname)) return')
    const firstNavigate = source.indexOf('navigate({', effect)
    expect(guard).toBeGreaterThan(effect)
    expect(guard).toBeLessThan(firstNavigate)
  })
})
