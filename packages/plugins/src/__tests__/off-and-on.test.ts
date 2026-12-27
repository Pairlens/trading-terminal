// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * An exchange that is switched off and on again must trade again.
 *
 * `destroy()` is final in our connectors, and the plugin manager used to bring
 * the destroyed one back. Every order, cancel and balance then failed with
 * "destroyed" until the app was restarted, and saving a connector's settings
 * did the same, because that switches it off and on too.
 *
 * The sweep walks every built-in plugin that places orders, so a new connector
 * is held to this without anyone remembering to add it here.
 */
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { PluginManager } from '@pairlens/plugin-system/manager'
import * as plugins from '../index'
import type { PluginFactory } from '@pairlens/plugin-system/manager'
import type { PluginManifest } from '@pairlens/plugin-system/types'

const exported = plugins as unknown as Record<string, unknown>

const EXCHANGES = Object.entries(exported).flatMap(([name, value]) => {
  const stem = /^(.+)Manifest$/.exec(name)?.[1]
  if (!stem) return []
  const manifest = value as PluginManifest
  const reads = manifest.capabilities.some((c) => c.id === 'trading:balances')
  const factory =
    exported[`create${stem[0].toUpperCase()}${stem.slice(1)}Plugin`]
  return reads && typeof factory === 'function'
    ? [{ manifest, factory: factory as PluginFactory }]
    : []
})

// Off in this file, however it is run. An exchange that answers puts the time
// in its refusal, and then no two refusals are the same.
const realFetch = globalThis.fetch
beforeAll(() => {
  globalThis.fetch = (() =>
    Promise.reject(new Error('no network in this test'))) as never
})
afterAll(() => {
  globalThis.fetch = realFetch
})

describe('an exchange switched off and on', () => {
  it('finds the connectors to check', () => {
    const ids = EXCHANGES.map((entry) => entry.manifest.id)
    expect(ids.length).toBeGreaterThan(19)
    expect(ids).toContain('okx-market-connector')
    expect(ids).toContain('binance-futures-market-connector')
    expect(ids).toContain('kalshi-market-connector')
    expect(ids).toContain('alpaca-market-connector')
  })

  for (const { manifest, factory } of EXCHANGES) {
    it(`${manifest.id} reaches the network again`, async () => {
      const market = manifest.capabilities.find(
        (c) => c.id === 'trading:balances',
      )!.markets[0]
      const config = {
        credentialId: 'account',
        apiKey: 'test',
        apiSecret: 'dGVzdA==',
        passphrase: 'test',
        mode: 'live',
        country: 'AR',
      }
      const manager = new PluginManager({ country: () => 'AR' })
      await manager.installPlugin(manifest, factory)
      const read = () =>
        manager
          .execute('trading:balances', { credentialId: 'account' }, { market })
          .then(() => 'answered', String)

      await manager.activatePlugin(manifest.id, config)
      const before = await read()
      await manager.deactivatePlugin(manifest.id)
      await manager.activatePlugin(manifest.id, config)

      // The network is off here, so a working connector fails at its first
      // request, and a spent one before it.
      expect(before).not.toContain(`${market}: destroyed`)
      expect(await read()).toBe(before)
      await manager.uninstallPlugin(manifest.id)
    })
  }
})
