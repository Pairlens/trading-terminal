// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Workflows, alerts and watchlists on several devices. The first two go to
 * addresses that 0.12 writes to as well, without looking what is there.
 */
import { beforeEach, describe, expect, test } from 'bun:test'

import { LocalPersistenceAdapter } from '@pairlens/persistence'

import { Device, Server, pretendDevices } from './devices'

const turnOn = pretendDevices()

const { settle } = await import('../account-copy')
const { automationCopy } = await import('../automation')
const { watchlistsCopy } = await import('../watchlists')
const { firstWatchlists, useWatchlistsStore } =
  await import('@/stores/watchlists-store')

let server = new Server()
let laptop = new Device()
let desktop = new Device()

beforeEach(() => {
  server = new Server()
  laptop = new Device()
  desktop = new Device()
})

const context = (user = 'user-1') => ({
  userId: user,
  fetch: server.fetch,
  allowed: () => true,
  syncedBefore: false,
})

describe('workflows and alerts', () => {
  const sync = async (on: Device) => {
    turnOn(on)
    await settle(automationCopy, context())
  }

  const flow = (id: string, updatedAt = 1, more: object = {}) => ({
    id,
    name: id,
    steps: [],
    edges: [],
    createdAt: 1,
    updatedAt,
    ...more,
  })
  const watches = (id: string, ruleId: string, more: object = {}) => ({
    id,
    ruleId,
    pair: 'BTC-USDT',
    market: 'okx',
    enabled: true,
    createdAt: 1,
    ...more,
  })
  const idsOn = (on: Device, key = 'workflows') =>
    ((on.read(key) ?? []) as Array<{ id: string }>).map(({ id }) => id)

  test('made on one device, they are on the other', async () => {
    laptop.write('workflows', [flow('w1')])
    laptop.write('notification-rules', [flow('r1')])
    laptop.write('notification-bindings', [watches('b1', 'r1')])
    await sync(laptop)
    await sync(desktop)
    for (const key of [
      'workflows',
      'notification-rules',
      'notification-bindings',
    ]) {
      expect(desktop.read(key)).toEqual(laptop.read(key))
    }
    const { puts } = server
    await sync(laptop)
    await sync(desktop)
    expect(server.puts).toBe(puts)
  })

  test('deleted on one device, they do not come back from the other', async () => {
    laptop.write('workflows', [flow('w1'), flow('w2')])
    laptop.write('notification-rules', [flow('r1')])
    laptop.write('notification-bindings', [watches('b1', 'r1')])
    await sync(laptop)
    await sync(desktop)

    desktop.write('workflows', [flow('w2')])
    desktop.write('notification-rules', [])
    desktop.write('notification-bindings', [])
    await sync(desktop)
    await sync(laptop)
    await sync(desktop)
    for (const device of [laptop, desktop]) {
      expect(idsOn(device)).toEqual(['w2'])
      expect(idsOn(device, 'notification-rules')).toEqual([])
      expect(idsOn(device, 'notification-bindings')).toEqual([])
    }
  })

  test('the last one can be deleted too', async () => {
    laptop.write('workflows', [flow('w1')])
    await sync(laptop)
    await sync(desktop)
    desktop.write('workflows', [])
    await sync(desktop)
    await sync(laptop)
    expect(idsOn(laptop)).toEqual([])
  })

  test('deleted and brought back is there again', async () => {
    laptop.write('workflows', [flow('w1')])
    await sync(laptop)
    laptop.write('workflows', [])
    await sync(laptop)
    laptop.write('workflows', [flow('w1')])
    await sync(laptop)
    await sync(desktop)
    expect(idsOn(laptop)).toEqual(['w1'])
    expect(idsOn(desktop)).toEqual(['w1'])
  })

  test('changed on both: the later change', async () => {
    laptop.write('workflows', [flow('w1')])
    await sync(laptop)
    await sync(desktop)
    laptop.write('workflows', [flow('w1', 30, { name: 'later' })])
    desktop.write('workflows', [flow('w1', 20, { name: 'earlier' })])
    await sync(laptop)
    await sync(desktop)
    await sync(laptop)
    expect(desktop.read('workflows')).toEqual(laptop.read('workflows'))
    expect(laptop.read('workflows')).toEqual([
      flow('w1', 30, { name: 'later' }),
    ])
  })

  test('a pair added to an alert that was deleted elsewhere goes with it', async () => {
    laptop.write('notification-rules', [flow('r1')])
    laptop.write('notification-bindings', [watches('b1', 'r1')])
    await sync(laptop)
    await sync(desktop)
    laptop.write('notification-rules', [])
    laptop.write('notification-bindings', [])
    await sync(laptop)
    desktop.write('notification-bindings', [
      watches('b1', 'r1'),
      watches('b2', 'r1'),
    ])
    await sync(desktop)
    expect(idsOn(desktop, 'notification-rules')).toEqual([])
    expect(idsOn(desktop, 'notification-bindings')).toEqual([])
  })

  test('0.12 sends its own set: what it left out is not deleted', async () => {
    laptop.write('workflows', [flow('w1')])
    await sync(laptop)
    laptop.write('workflows', [flow('w1'), flow('w2')])
    await sync(laptop)
    server.workflows = [flow('w1', 9)]
    await sync(laptop)
    await sync(desktop)
    expect(idsOn(laptop)).toEqual(['w1', 'w2'])
    expect(idsOn(desktop).sort()).toEqual(['w1', 'w2'])
  })

  test('0.12 sends one that was deleted elsewhere: it stays deleted', async () => {
    laptop.write('workflows', [flow('w1'), flow('w2')])
    await sync(laptop)
    laptop.write('workflows', [flow('w2')])
    await sync(laptop)

    const old = [flow('w1'), flow('w2')]
    server.workflows = old
    desktop.write('workflows', old)
    await sync(laptop)
    expect(idsOn(laptop)).toEqual(['w2'])
    // And when that one is updated, it goes there as well.
    await sync(desktop)
    expect(idsOn(desktop)).toEqual(['w2'])
  })

  test('0.12 worked on one after it was deleted elsewhere: it is back', async () => {
    laptop.write('workflows', [flow('w1')])
    await sync(laptop)
    laptop.write('workflows', [])
    await sync(laptop)
    const later = flow('w1', Date.now() + 1000)
    server.workflows = [later]
    desktop.write('workflows', [later])
    await sync(laptop)
    await sync(desktop)
    expect(idsOn(laptop)).toEqual(['w1'])
    expect(idsOn(desktop)).toEqual(['w1'])
  })

  test('an account that lost its data gets it back from a device', async () => {
    laptop.write('workflows', [flow('w1')])
    await sync(laptop)
    server = new Server()
    await sync(laptop)
    await sync(desktop)
    expect(idsOn(laptop)).toEqual(['w1'])
    expect(idsOn(desktop)).toEqual(['w1'])
  })

  test('no room here: nothing changes, and nothing counts as deleted', async () => {
    laptop.write('workflows', [flow('w1'), flow('w2')])
    laptop.write('notification-rules', [flow('r1')])
    await sync(laptop)
    desktop.room = 100
    await expect(sync(desktop)).rejects.toThrow('no room')
    expect(desktop.read('workflows')).toBeUndefined()
    desktop.room = Infinity
    await sync(desktop)
    expect(idsOn(desktop)).toEqual(['w1', 'w2'])
  })

  test('a server that takes no writes: nothing is lost, and it goes later', async () => {
    laptop.write('workflows', [flow('w1'), flow('w2')])
    await sync(laptop)
    await sync(desktop)
    server.takesWrites = false
    laptop.write('workflows', [flow('w2'), flow('w3')])
    await expect(sync(laptop)).rejects.toThrow('503')
    server.takesWrites = true
    await sync(laptop)
    await sync(desktop)
    expect(idsOn(desktop).sort()).toEqual(['w2', 'w3'])
  })
})

describe('watchlists', () => {
  const store = () => useWatchlistsStore.getState()

  /** The terminal on that device: it reads its lists and compares them. */
  const open = async (on: Device, user = 'user-1') => {
    store().dispose()
    turnOn(on)
    await store().init(new LocalPersistenceAdapter(), user)
  }
  const sync = () => settle(watchlistsCopy, context())
  const look = async (on: Device) => {
    await open(on)
    await sync()
  }

  const starters = firstWatchlists()
  const [favorites, crypto, equities] = starters.map(({ id }) => id)
  const symbolsOf = (id: string) =>
    store().state.lists.find((list) => list.id === id)?.symbols
  const names = () => store().state.lists.map(({ name }) => name)

  test('a list made on one device is on the other', async () => {
    await open(laptop)
    const id = store().createList('Majors')
    store().addToWatchlist('BTC-USDT', [id, favorites])
    await sync()
    await look(desktop)
    expect(names()).toContain('Majors')
    expect(symbolsOf(id)).toEqual(['spot:BTC-USDT'])
    expect(symbolsOf(favorites)).toEqual(['spot:BTC-USDT'])
    // Which list is open is up to the device.
    expect(store().state.activeListId).toBe(crypto)

    await open(desktop)
    expect(names()).toContain('Majors')
  })

  test('nobody touched the first lists: they are not sent', async () => {
    await look(laptop)
    expect(server.boards.get('watchlists')?.panels).toEqual({
      version: 1,
      items: {},
    })
  })

  test('taken out of a first list, it is not brought back by a new device', async () => {
    await open(laptop)
    const [gone, ...left] = symbolsOf(crypto) ?? []
    store().removeFromWatchlist(gone.replace('spot:', ''), crypto)
    expect(symbolsOf(crypto)).toEqual(left)
    await sync()
    await look(desktop)
    expect(symbolsOf(crypto)).toEqual(left)
    await look(laptop)
    expect(symbolsOf(crypto)).toEqual(left)
  })

  test('a deleted first list is gone on a new device too', async () => {
    await open(laptop)
    store().deleteList(crypto)
    await sync()
    await look(desktop)
    expect(store().state.lists.map(({ id }) => id)).toEqual([
      favorites,
      equities,
    ])
    expect(store().state.activeListId).toBe(favorites)
    await look(laptop)
    expect(store().state.lists).toHaveLength(2)
  })

  test('a deleted list does not come back, an emptied one stays empty', async () => {
    await open(laptop)
    const id = store().createList('Majors')
    store().addToWatchlist('BTC-USDT', [favorites])
    await sync()
    await look(desktop)
    store().deleteList(id)
    store().removeFromWatchlist('BTC-USDT', favorites)
    await sync()
    await look(laptop)
    expect(names()).not.toContain('Majors')
    expect(symbolsOf(favorites)).toEqual([])
    await look(desktop)
    expect(names()).not.toContain('Majors')
    expect(symbolsOf(favorites)).toEqual([])
  })

  test('two devices with favorites of their own end up with all of them', async () => {
    await open(laptop)
    store().addToWatchlist('BTC-USDT', [favorites])
    store().addToWatchlist('ETH-USDT', [favorites])
    await sync()
    // Written by an early version, without its kind.
    desktop.write('persistence:watchlists:user-1', {
      activeListId: favorites,
      lists: [
        { id: favorites, name: 'Favorites', symbols: ['ETH-USDT', 'SOL-USDT'] },
      ],
    })
    await look(desktop)
    const all = ['spot:BTC-USDT', 'spot:ETH-USDT', 'SOL-USDT']
    expect(symbolsOf(favorites)).toEqual(all)
    await look(laptop)
    expect(symbolsOf(favorites)).toEqual(all)
  })

  test('another window changed them and this one has not heard yet', async () => {
    await open(laptop)
    const id = store().createList('Majors')
    await sync()
    // What this window still has on screen when the other one adds a list.
    const { state } = store()
    store().createList('Made in the other window')
    useWatchlistsStore.setState({ state })
    await sync()
    expect(names()).toContain('Majors')
    await look(desktop)
    expect(names()).toContain('Made in the other window')
    store().deleteList(id)
    await sync()
    turnOn(laptop)
    useWatchlistsStore.setState({ state })
    await sync()
    expect(names()).not.toContain('Majors')
    expect(names()).toContain('Made in the other window')
  })

  test('waits until the lists of this account are read', async () => {
    await open(laptop, 'local')
    await sync()
    expect(server.puts).toBe(0)
  })

  test('no room here: the lists stay as they are', async () => {
    await open(laptop)
    store().createList('Majors')
    await sync()
    await open(desktop)
    desktop.room = 100
    await expect(sync()).rejects.toThrow('no room')
    expect(names()).not.toContain('Majors')
    desktop.room = Infinity
    await sync()
    expect(names()).toContain('Majors')
  })
})
