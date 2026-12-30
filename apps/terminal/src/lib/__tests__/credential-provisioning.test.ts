// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { PluginManager } from '@pairlens/plugin-system/manager'
import { connectorsForCredential } from '../market-data-provider'
import type { PluginManifest } from '@pairlens/shared/plugin-types'

/**
 * An exchange that is switched off and on in the Plugin Store comes back as a
 * new instance that knows no key. It gets one because nothing is recorded for
 * it while it is off. Handing keys to every INSTALLED connector recorded one
 * for the switched-off instance, so the new one was skipped and every order,
 * cancel and balance on that exchange failed until a reload.
 */
describe('which connectors are handed a key', () => {
  const kraken = {
    id: 'kraken-market-connector',
    name: 'Kraken',
    version: '0.1.0',
    capabilities: [],
  } as unknown as PluginManifest

  test('only the ones that are switched on', async () => {
    const manager = new PluginManager()
    await manager.installPlugin(kraken, (manifest) => ({
      manifest,
      status: 'installed',
      config: {},
      execute: async () => null,
    }))
    const served = () =>
      connectorsForCredential(manager.getInstalledPlugins(), 'kraken')

    expect(served()).toEqual([])
    await manager.activatePlugin(kraken.id, {})
    const [first] = served()
    expect(first?.manifest.id).toBe(kraken.id)

    await manager.deactivatePlugin(kraken.id)
    expect(served()).toEqual([])

    await manager.activatePlugin(kraken.id, {})
    expect(served()).toHaveLength(1)
    expect(served()[0]).not.toBe(first)
  })

  test('futures that trade with the key for coins take no other', async () => {
    const manager = new PluginManager()
    const futures = {
      ...kraken,
      id: 'kraken-futures-market-connector',
      metadata: { credentialAlias: 'kraken' },
    } as unknown as PluginManifest
    for (const each of [kraken, futures]) {
      await manager.installPlugin(each, (manifest) => ({
        manifest,
        status: 'installed',
        config: {},
        execute: async () => null,
      }))
      await manager.activatePlugin(each.id, {})
    }
    const served = (market: string) =>
      connectorsForCredential(manager.getInstalledPlugins(), market).map(
        ({ manifest }) => manifest.id,
      )

    expect(served('kraken')).toEqual([kraken.id, futures.id])
    // A key from before 0.16, which Kraken would no longer know.
    expect(served('kraken-futures')).toEqual([])
  })
})
