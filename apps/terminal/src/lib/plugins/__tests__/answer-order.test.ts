// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { afterAll, beforeEach, describe, expect, it, mock } from 'bun:test'
import { PluginManager } from '@pairlens/plugin-system'
import type { PluginManifest } from '@pairlens/plugin-system'

/**
 * The order lives on the device and the account keeps the first of each. Two
 * copies of one choice, so what has to hold is that neither quietly undoes the
 * other: not a failed save, not a reset on another device, not a plugin that is
 * no longer here.
 */

// `mock.module` is process-global and bun runs every test file in one process,
// in whatever order the disk lists them. A stand-in left behind here became the
// sync tests' own preferences module, so both are put back at the end.
const realApi = { ...(await import('@/lib/api')) }
const realSyncPreferences = {
  ...(await import('@/lib/sync/sync-preferences')),
}
const realStorage = globalThis.localStorage as Storage | undefined
afterAll(() => {
  void mock.module('@/lib/api', () => realApi)
  void mock.module('@/lib/sync/sync-preferences', () => realSyncPreferences)
  if (realStorage) globalThis.localStorage = realStorage
})

const setPluginPin = mock((_: unknown) => Promise.resolve({}))
const removePluginPin = mock((_c: string, _m: string) =>
  Promise.resolve({ ok: true }),
)
void mock.module('@/lib/api', () => ({
  ...realApi,
  api: { setPluginPin, removePluginPin },
}))

let syncOn = true
void mock.module('@/lib/sync/sync-preferences', () => ({
  ...realSyncPreferences,
  isDomainSyncEnabled: () => syncOn,
}))

const kept = new Map<string, string>()
globalThis.localStorage = {
  getItem: (k: string) => kept.get(k) ?? null,
  setItem: (k: string, v: string) => void kept.set(k, v),
  removeItem: (k: string) => void kept.delete(k),
  clear: () => kept.clear(),
  key: () => null,
  length: 0,
}

const {
  applyServerPins,
  leaveAnswerOrders,
  resetAnswerOrders,
  restoreAnswerOrders,
  setAnswerOrder,
} = await import('../answer-order')

const POOLS = 'market-data:pool-stats'
const POOLS_PIN = { capability: POOLS, market: '*' } as const

async function managerWith(...ids: Array<string>): Promise<PluginManager> {
  const manager = new PluginManager({ timeframe: '15m', mode: 'paper' })
  for (const [i, id] of ids.entries()) {
    const manifest = {
      id,
      name: id,
      version: '1.0.0',
      description: '',
      author: 'test',
      tier: 'free',
      executionEnv: 'main',
      capabilities: [{ id: POOLS, markets: ['*'], priority: i + 1 }],
    } as unknown as PluginManifest
    await manager.installPlugin(manifest, (own) => ({
      manifest: own,
      status: 'installed',
      activate: () => Promise.resolve(),
      deactivate: () => Promise.resolve(),
      execute: () => Promise.resolve(null),
    }))
  }
  restoreAnswerOrders(manager)
  return manager
}

const settle = () => new Promise((done) => setTimeout(done, 0))
const order = (manager: PluginManager) => manager.getUserOrder(POOLS, '*')

beforeEach(() => {
  kept.clear()
  syncOn = true
  setPluginPin.mockClear()
  removePluginPin.mockClear()
})

describe('an order made here', () => {
  it('is there again after a restart, signed in or not', async () => {
    const manager = await managerWith('a', 'b', 'c')
    setAnswerOrder(manager, {
      ...POOLS_PIN,
      ids: ['c', 'a', 'b'],
      signedIn: false,
    })
    expect(setPluginPin).not.toHaveBeenCalled()
    expect(order(await managerWith('a', 'b', 'c'))).toEqual(['c', 'a', 'b'])
  })

  it('tells the account who is first', async () => {
    const manager = await managerWith('a', 'b')
    setAnswerOrder(manager, { ...POOLS_PIN, ids: ['b', 'a'], signedIn: true })
    expect(setPluginPin).toHaveBeenCalledWith({ ...POOLS_PIN, pluginId: 'b' })
  })

  it('stands when the save fails, and is sent again', async () => {
    const manager = await managerWith('a', 'b')
    setPluginPin.mockImplementationOnce(() => Promise.reject(new Error('off')))
    setAnswerOrder(manager, { ...POOLS_PIN, ids: ['b', 'a'], signedIn: true })
    await settle()

    // The account still says "a" from before.
    applyServerPins(manager, [{ ...POOLS_PIN, pluginId: 'a' }])
    expect(order(manager)).toEqual(['b', 'a'])
    expect(setPluginPin).toHaveBeenLastCalledWith({
      ...POOLS_PIN,
      pluginId: 'b',
    })
  })

  it('a reset that never got out is sent again too', async () => {
    const manager = await managerWith('a', 'b')
    setAnswerOrder(manager, { ...POOLS_PIN, ids: ['b', 'a'], signedIn: true })
    await settle()
    removePluginPin.mockImplementationOnce(() =>
      Promise.reject(new Error('off')),
    )
    resetAnswerOrders(manager, true)
    await settle()

    applyServerPins(manager, [{ ...POOLS_PIN, pluginId: 'b' }])
    expect(order(manager)).toEqual([])
    expect(removePluginPin).toHaveBeenCalledTimes(2)
  })
})

describe('what the account says', () => {
  it('goes first here, with the rest of the order behind it', async () => {
    const manager = await managerWith('a', 'b', 'c')
    setAnswerOrder(manager, {
      ...POOLS_PIN,
      ids: ['c', 'b', 'a'],
      signedIn: true,
    })
    await settle()
    expect(applyServerPins(manager, [{ ...POOLS_PIN, pluginId: 'a' }])).toBe(1)
    expect(order(manager)).toEqual(['a', 'c', 'b'])
    expect(order(await managerWith('a', 'b', 'c'))).toEqual(['a', 'c', 'b'])
  })

  it('leaves the order alone when they agree on the first', async () => {
    const manager = await managerWith('a', 'b', 'c')
    setAnswerOrder(manager, {
      ...POOLS_PIN,
      ids: ['c', 'b', 'a'],
      signedIn: true,
    })
    await settle()
    expect(applyServerPins(manager, [{ ...POOLS_PIN, pluginId: 'c' }])).toBe(0)
    expect(order(manager)).toEqual(['c', 'b', 'a'])
  })

  it('a choice reset on another device is reset here', async () => {
    const manager = await managerWith('a', 'b')
    setAnswerOrder(manager, { ...POOLS_PIN, ids: ['b', 'a'], signedIn: true })
    await settle()
    expect(applyServerPins(manager, [])).toBe(1)
    expect(order(manager)).toEqual([])
  })

  it('an order made signed out goes up at sign-in', async () => {
    const manager = await managerWith('a', 'b')
    setAnswerOrder(manager, { ...POOLS_PIN, ids: ['b', 'a'], signedIn: false })
    expect(applyServerPins(manager, [])).toBe(0)
    expect(order(manager)).toEqual(['b', 'a'])
    expect(setPluginPin).toHaveBeenCalledWith({ ...POOLS_PIN, pluginId: 'b' })
  })

  it('says nothing while plugins do not sync', async () => {
    const manager = await managerWith('a', 'b')
    syncOn = false
    setAnswerOrder(manager, { ...POOLS_PIN, ids: ['b', 'a'], signedIn: true })
    expect(setPluginPin).not.toHaveBeenCalled()
    expect(applyServerPins(manager, [])).toBe(0)
    expect(order(manager)).toEqual(['b', 'a'])
  })
})

describe('a plugin that is not here any more', () => {
  it('is taken off the account, not only skipped', async () => {
    const manager = await managerWith('a')
    expect(
      applyServerPins(manager, [
        { capability: POOLS, market: 'okx', pluginId: 'gone' },
      ]),
    ).toBe(0)
    expect(manager.getUserOrders()).toEqual([])
    expect(removePluginPin).toHaveBeenCalledWith(POOLS, 'okx')
  })

  it('leaves the line and the next one moves up', async () => {
    const manager = await managerWith('a', 'b', 'c')
    setAnswerOrder(manager, {
      ...POOLS_PIN,
      ids: ['c', 'b', 'a'],
      signedIn: true,
    })
    leaveAnswerOrders(manager, 'c', true)
    expect(order(manager)).toEqual(['b', 'a'])
    expect(setPluginPin).toHaveBeenLastCalledWith({
      ...POOLS_PIN,
      pluginId: 'b',
    })
  })

  it('alone in its order, it leaves nothing behind', async () => {
    const manager = await managerWith('a', 'b')
    setAnswerOrder(manager, { ...POOLS_PIN, ids: ['b'], signedIn: true })
    await settle()
    leaveAnswerOrders(manager, 'b', true)
    await settle()
    expect(manager.getUserOrders()).toEqual([])
    expect(removePluginPin).toHaveBeenCalledWith(POOLS, '*')
    expect(kept.size).toBe(0)
  })
})
