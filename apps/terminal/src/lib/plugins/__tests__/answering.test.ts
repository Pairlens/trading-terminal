// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { PluginManager } from '@pairlens/plugin-system/manager'

import type { PluginManifest } from '@pairlens/shared/plugin-types'
import { answeringKey } from '@/lib/plugins/answering'

const manifest = (id: string, capability: string) =>
  ({
    id,
    name: id,
    version: '1.0.0',
    capabilities: [{ id: capability, markets: ['*'], priority: 5 }],
  }) as unknown as PluginManifest

async function start(manager: PluginManager, id: string, capability: string) {
  await manager.installPlugin(manifest(id, capability), (m) => ({
    manifest: m,
    status: 'installed',
    config: {},
    execute: () => Promise.resolve(null),
  }))
  await manager.activatePlugin(id, {})
}

const key = (manager: PluginManager) =>
  answeringKey(manager.getPluginsForCapability('market-data:discovery'))

describe('the key for what a plugin answers', () => {
  test('stays the same while other plugins start', async () => {
    const manager = new PluginManager()
    expect(key(manager)).toBe('')
    await start(manager, 'catalog', 'market-data:discovery')
    const before = key(manager)
    expect(before).toStartWith('catalog#')
    await start(manager, 'a-theme', 'theme:override')
    await start(manager, 'an-exchange', 'market-data:candles')
    expect(key(manager)).toBe(before)
  })

  test('moves when one of its own is added, switched or configured', async () => {
    const manager = new PluginManager()
    await start(manager, 'catalog', 'market-data:discovery')
    const seen = [key(manager)]
    await start(manager, 'another', 'market-data:discovery')
    seen.push(key(manager))
    await manager.deactivatePlugin('another')
    expect(key(manager)).toBe(seen[0])
    // Saving settings: off, and on again with the new ones.
    await manager.deactivatePlugin('catalog')
    expect(key(manager)).toBe('')
    await manager.activatePlugin('catalog', { apiKey: 'x' })
    seen.push(key(manager))
    expect(new Set(seen).size).toBe(3)
  })
})
