// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { PluginManager } from '@pairlens/plugin-system'

import { followLedger, takeAccountStates } from '../account-plugin-states'
import { getLedger, saveLedger } from '../plugin-ledger'
import { registerSecretFields } from '../plugin-secret-fields'
import type { PluginManifest } from '@pairlens/plugin-system/types'
import type { PluginLedgerEntry } from '../plugin-ledger'

const entry = (
  pluginId: string,
  over: Partial<PluginLedgerEntry> = {},
): PluginLedgerEntry => ({
  pluginId,
  source: 'bootstrap',
  version: '1.0.0',
  enabled: true,
  config: {},
  ...over,
})

const keep = (...entries: Array<PluginLedgerEntry>) =>
  saveLedger(Object.fromEntries(entries.map((e) => [e.pluginId, e])))

const hadStorage = globalThis.localStorage
beforeEach(() => {
  const kept = new Map<string, string>()
  globalThis.localStorage = {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
    clear: () => kept.clear(),
    key: () => null,
    get length() {
      return kept.size
    },
  }
})
afterEach(() => {
  globalThis.localStorage = hadStorage
})

describe('takeAccountStates', () => {
  test('names only the plugins the account changes', () => {
    keep(
      entry('okx', { config: { region: 'eu', paper: true } }),
      entry('gate'),
      entry('mexc'),
    )
    const changed = takeAccountStates(
      [
        // The same settings in another order are the same settings.
        {
          pluginId: 'okx',
          enabled: true,
          config: { paper: true, region: 'eu' },
        },
        { pluginId: 'gate', enabled: false, config: {} },
        { pluginId: 'mexc', enabled: true, config: { fast: true } },
      ],
      getLedger(),
      [],
    )
    expect(changed).toEqual(['gate', 'mexc'])
    expect(getLedger()['gate'].enabled).toBe(false)
    expect(getLedger()['mexc'].config).toEqual({ fast: true })
  })

  test('what was switched while the server was thinking stands', () => {
    keep(entry('okx'), entry('gate'))
    const asked = getLedger()
    keep(entry('okx', { enabled: false }), entry('gate'))
    const changed = takeAccountStates(
      [
        { pluginId: 'okx', enabled: true, config: {} },
        { pluginId: 'gate', enabled: false, config: {} },
      ],
      asked,
      [],
    )
    expect(changed).toEqual(['gate'])
    expect(getLedger()['okx'].enabled).toBe(false)
  })

  test('what the account had not heard of stands', () => {
    keep(entry('okx', { enabled: false }), entry('gate', { enabled: false }))
    // Sent while the question was on its way, and the answer is from before.
    const changed = takeAccountStates(
      [
        { pluginId: 'okx', enabled: true, config: {} },
        { pluginId: 'gate', enabled: true, config: {} },
      ],
      getLedger(),
      ['okx'],
    )
    expect(changed).toEqual(['gate'])
    expect(getLedger()['okx'].enabled).toBe(false)
  })

  test('brings nothing back that was uninstalled, and adds nothing', () => {
    keep(entry('okx', { enabled: false, tombstoned: true }))
    expect(
      takeAccountStates(
        [
          { pluginId: 'okx', enabled: true, config: {} },
          { pluginId: 'never-here', enabled: true, config: {} },
        ],
        getLedger(),
        [],
      ),
    ).toEqual([])
    expect(Object.keys(getLedger())).toEqual(['okx'])
  })

  test('a key still in the ledger survives, one from the server is dropped', () => {
    registerSecretFields({
      id: 'some-ai',
      config: { apiKey: { type: 'secret', label: 'Key' } },
    } as unknown as PluginManifest)
    keep(entry('some-ai', { config: { apiKey: 'mine', model: 'a' } }))
    takeAccountStates(
      [
        {
          pluginId: 'some-ai',
          enabled: true,
          config: { apiKey: 'theirs', model: 'b' },
        },
      ],
      getLedger(),
      [],
    )
    expect(getLedger()['some-ai'].config).toEqual({
      apiKey: 'mine',
      model: 'b',
    })
  })

  test('the old basic-symbols settings move to pairlens-core once', () => {
    keep(entry('pairlens-core'))
    const states = [
      { pluginId: 'basic-symbols', enabled: true, config: { extra: 'x' } },
    ]
    expect(takeAccountStates(states, getLedger(), [])).toEqual([
      'pairlens-core',
    ])
    expect(takeAccountStates(states, getLedger(), [])).toEqual([])
  })
})

describe('followLedger', () => {
  const setUp = async (config: PluginManifest['config'] = {}) => {
    const log: Array<string> = []
    const manager = new PluginManager()
    const install = (id: string) =>
      manager.installPlugin(
        { id, version: '1.0.0', capabilities: [], config } as never,
        (manifest) =>
          ({
            manifest,
            status: 'installed',
            config: {},
            initialize: (given: Record<string, unknown>) => {
              log.push(`start ${id} ${JSON.stringify(given)}`)
              return Promise.resolve()
            },
            destroy: () => {
              log.push(`stop ${id}`)
              return Promise.resolve()
            },
            execute: () => Promise.resolve(null),
          }) as never,
      )
    return { log, manager, install }
  }

  test('switches off, switches on, and leaves the rest running', async () => {
    const { log, manager, install } = await setUp()
    for (const id of ['off', 'on', 'panels']) await install(id)
    await manager.activatePlugin('off', {})
    await manager.activatePlugin('panels', {})
    log.length = 0
    keep(
      entry('off', { enabled: false }),
      entry('on'),
      // Its settings changed and it takes none: restarting it would only take
      // its panels off the board.
      entry('panels', { config: { left: 'over' } }),
    )
    await followLedger(manager, ['off', 'on', 'panels'])
    expect(log).toEqual(['stop off', 'start on {}'])
  })

  test('a running plugin with new settings starts again with them', async () => {
    const { log, manager, install } = await setUp({
      region: { type: 'string', label: 'Region' },
    } as never)
    await install('okx')
    await manager.activatePlugin('okx', { region: 'us' })
    log.length = 0
    keep(entry('okx', { config: { region: 'eu' } }))
    await followLedger(manager, ['okx'])
    expect(log).toEqual(['stop okx', 'start okx {"region":"eu"}'])
  })
})

describe('the start of the terminal', () => {
  const source = readFileSync(
    join(import.meta.dir, '../../pairlens-provider.tsx'),
    'utf8',
  )

  // A server that takes a request and never answers left a signed-in user in
  // front of an empty board for as long as it lasted.
  test('no connector waits for the Pairlens server', () => {
    const start = source.indexOf('const setup = async () => {')
    const ready = source.indexOf('setPluginsReady(true)')
    expect(start).toBeGreaterThan(-1)
    expect(ready).toBeGreaterThan(start)
    const boot = source.slice(start, ready)
    expect(boot).toContain('.getPluginStates()')
    expect(boot).not.toMatch(/await\s+api\b/)
    expect(boot).not.toMatch(/await\s+\w*(?:states|pins|entitlements)\w*/i)
  })
})
