// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Every path that can move money asks for readiness first.
 *
 * Read from source on purpose. These paths live inside providers and hooks
 * that need a plugin manager, a vault and a React tree to run, and what this
 * test protects is a single line in each: a refactor that drops one leaves
 * every behavioral test green while an Explorer profile trades. The
 * behavioral side is covered in trading-readiness.test.ts and the store tests.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, test } from 'bun:test'

const SRC = resolve(import.meta.dir, '..', '..')
const read = (path: string) => readFileSync(resolve(SRC, path), 'utf8')

/** The body of a named function or `useCallback` assignment, roughly. */
function bodyOf(source: string, name: string): string {
  const start = source.search(new RegExp(`(const|function)\\s+${name}\\b`))
  expect(start).toBeGreaterThan(-1)
  return source.slice(start, start + 12000)
}

describe('the trading gate covers every write path', () => {
  test('both credential stores assert readiness before the vault check', () => {
    for (const path of [
      'stores/credentials-store.ts',
      'stores/wallets-store.ts',
    ]) {
      const source = read(path)
      const gate = source.indexOf('assertTradingReady()')
      const vault = source.indexOf('await assertCanAddCredential()')
      expect(gate).toBeGreaterThan(-1)
      expect(vault).toBeGreaterThan(gate)
    }
  })

  test('the guarded order path asserts, and the attended one opens the gate', () => {
    const guarded = bodyOf(
      read('lib/orders/guarded-order.ts'),
      'createGuardedOrder',
    )
    expect(guarded).toContain('assertTradingReady(')
    expect(guarded.indexOf('assertTradingReady(')).toBeLessThan(
      guarded.search(/execute\(\s*'trading:orders'/),
    )
    const attended = bodyOf(read('lib/market-data-provider.tsx'), 'placeOrder')
    expect(attended).toContain("ensureTradingReady('order'")
  })

  test('reduce-only orders stay open, so nobody is locked inside a position', () => {
    for (const path of [
      'lib/orders/guarded-order.ts',
      'lib/market-data-provider.tsx',
    ]) {
      expect(read(path), path).toContain('order.reduceOnly !== true')
    }
  })

  test('a venue that is closed where they live is asked about everywhere', () => {
    for (const [path, says] of [
      ['stores/credentials-store.ts', 'assertMayConnect('],
      ['lib/orders/guarded-order.ts', 'assertMayOrder('],
      ['lib/market-data-provider.tsx', 'assertMayOrder('],
      ['lib/plugin-host-provider.tsx', 'assertMayOrder('],
    ]) {
      expect(read(path), path).toContain(says)
    }
  })

  test('LP increases, bridges and plugin calls are gated too', () => {
    expect(read('hooks/use-lp-write.ts')).toContain(
      "requestTradingSetup('order')",
    )
    expect(read('lib/dex/bridge-execution.ts')).toContain(
      "ensureTradingReady('order')",
    )
    const host = read('lib/plugin-host-provider.tsx')
    expect(host).toContain('isPluginTradingWrite(capability, params)')
    expect(host).toContain('assertTradingReady()')
  })

  test('the connect wizard asks before the vault, at every entry', () => {
    const source = read('hooks/use-connect-wizard-state.ts')
    expect(source).toContain("requestTradingSetup('connect')")
    expect(source).toContain('isTradingSetupRequired(')
  })

  test('the gate host is mounted above both shells', () => {
    const layout = read('routes/_terminal.tsx')
    expect(layout).toContain('<TradingGateHost />')
    expect(layout).not.toContain('beforeLoad')
  })
})
