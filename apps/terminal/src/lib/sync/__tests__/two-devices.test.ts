// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * One account on several devices, at a server that keeps what it is sent the
 * way ours does. What is made on one has to be on the other, and nothing may
 * be lost on the way there.
 */
import { beforeEach, describe, expect, test } from 'bun:test'

import { Device, Server, pretendDevices } from './devices'
import type { Items } from '../two-sides'
import type {
  CustomWorkspaceDefinition,
  TerminalLayout,
} from '@/lib/layout/types'

const turnOn = pretendDevices()

const { noteChangedHere, settle } = await import('../account-copy')
const { boardsCopy } = await import('../boards')
const { chartMarksCopy } = await import('../chart-marks')
const { pairWorkspaceFor } =
  await import('@/lib/layout/workspaces/pair-workspace')

// ── What happens ─────────────────────────────────────────────────────

let server = new Server()
let laptop = new Device()
let desktop = new Device()

beforeEach(() => {
  server = new Server()
  laptop = new Device()
  desktop = new Device()
})

async function sync(
  on: Device,
  { user = 'user-1', syncedBefore = false, allowed = (): boolean => true } = {},
): Promise<Items> {
  turnOn(on)
  const context = { userId: user, fetch: server.fetch, allowed, syncedBefore }
  const lost = await settle(boardsCopy, context)
  await settle(chartMarksCopy, context)
  return lost
}

let clock = 0
/** Somebody changes a board, a workspace or its variables. */
function change(on: Device, key: string, value: unknown): void {
  turnOn(on)
  on.write(key, value)
  noteChangedHere(key)
  // Two changes in the same test are not in the same millisecond.
  on.write(`sync-ts:${key}`, Date.now() - 1_000_000 + ++clock * 1000)
}

const SPOT = 'terminal.layout'
const spotDefault = pairWorkspaceFor('spot').defaultPreset

/** A board nobody ships: one chart that stays on the pair of this name. */
const board = (id: string): TerminalLayout => ({
  version: 1,
  columns: [
    {
      id,
      widthPercent: 100,
      cells: [
        {
          id: `${id}-cell`,
          heightPercent: 100,
          activeTabIndex: 0,
          panes: [{ id: `${id}-pane`, type: 'chart', overrides: { pair: id } }],
        },
      ],
    },
  ],
})

const workspace = (
  id: string,
  more: Partial<CustomWorkspaceDefinition> = {},
): CustomWorkspaceDefinition => ({
  id,
  name: id,
  variables: [],
  defaultLayout: board(`${id}-default`),
  createdAt: 1,
  updatedAt: 1,
  ...more,
})

const saved = (
  workspaces: Array<CustomWorkspaceDefinition>,
  folders: Array<unknown> = [],
) => ({ workspaces, folders })

const namesOn = (on: Device): Array<string> =>
  (on.read('custom-workspaces') as ReturnType<typeof saved>).workspaces.map(
    ({ name }) => name,
  )

const line = (id: string, more: object = {}) => ({ id, type: 'line', ...more })

describe('a board', () => {
  test('arranged on one device is on the other, and so is the next change', async () => {
    change(laptop, SPOT, board('mine'))
    await sync(laptop)
    await sync(desktop)
    expect(desktop.read(SPOT)).toEqual(board('mine'))

    change(desktop, SPOT, board('changed'))
    await sync(desktop)
    await sync(laptop)
    expect(laptop.read(SPOT)).toEqual(board('changed'))
  })

  test('a new device does not send the defaults it draws', async () => {
    change(laptop, SPOT, board('mine'))
    await sync(laptop)

    desktop.write(SPOT, spotDefault)
    const lost = await sync(desktop)
    expect(desktop.read(SPOT)).toEqual(board('mine'))
    expect(lost).toEqual({})
    await sync(laptop)
    expect(laptop.read(SPOT)).toEqual(board('mine'))
  })

  test('nobody arranged anything: the account holds no board', async () => {
    laptop.write(SPOT, spotDefault)
    await sync(laptop)
    expect(server.boards.get('boards')?.panels).toEqual({
      version: 1,
      items: {},
    })
  })

  test('a second look sends nothing', async () => {
    change(laptop, SPOT, board('mine'))
    laptop.write('terminal.drawings', { 'BTC-USDT': [line('a')] })
    await sync(laptop)
    const { puts } = server
    await sync(laptop)
    await sync(desktop)
    await sync(laptop)
    expect(server.puts).toBe(puts)
  })

  test('opening a tab is not a change', async () => {
    const tabs = (open: number): TerminalLayout => {
      const layout = board('mine')
      const [cell] = layout.columns[0].cells
      cell.panes.push({ id: 'second', type: 'orderbook' })
      cell.activeTabIndex = open
      return layout
    }
    change(laptop, SPOT, tabs(0))
    await sync(laptop)
    await sync(desktop)
    const { puts } = server
    desktop.write(SPOT, tabs(1))
    await sync(desktop)
    await sync(laptop)
    expect(server.puts).toBe(puts)
    expect(desktop.read(SPOT)).toEqual(tabs(1))
    expect(laptop.read(SPOT)).toEqual(tabs(0))
  })

  test('going back to the default is a change like any other', async () => {
    change(laptop, SPOT, board('mine'))
    await sync(laptop)
    await sync(desktop)
    change(desktop, SPOT, spotDefault)
    await sync(desktop)
    await sync(laptop)
    expect(laptop.read(SPOT)).toEqual(spotDefault)
  })

  test('changed on both: the later one stays, the other is handed back', async () => {
    change(laptop, SPOT, board('first'))
    await sync(laptop)
    await sync(desktop)

    change(desktop, SPOT, board('older'))
    change(laptop, SPOT, board('newer'))
    await sync(laptop)
    const lost = await sync(desktop)
    expect(lost).toEqual({ [SPOT]: board('older') })
    expect(desktop.read(SPOT)).toEqual(board('newer'))
  })

  test('a new device with a board of its own gets it handed back', async () => {
    change(laptop, SPOT, board('account'))
    await sync(laptop)
    change(desktop, SPOT, board('own'))
    expect(await sync(desktop)).toEqual({ [SPOT]: board('own') })
    expect(desktop.read(SPOT)).toEqual(board('account'))
  })
})

describe('a workspace', () => {
  test('comes with its board, its variables and its folder', async () => {
    const folder = { id: 'f1', name: 'Desks', parentId: null, order: 0 }
    change(
      laptop,
      'custom-workspaces',
      saved([workspace('w1', { folderId: 'f1' })], [folder]),
    )
    change(laptop, 'workspace.w1.layout', board('w1-arranged'))
    change(laptop, 'workspace-vars:w1', { pair: 'ETH-USDT' })
    await sync(laptop)
    await sync(desktop)

    expect(desktop.read('custom-workspaces')).toEqual(
      laptop.read('custom-workspaces'),
    )
    expect(desktop.read('workspace.w1.layout')).toEqual(board('w1-arranged'))
    expect(desktop.read('workspace-vars:w1')).toEqual({ pair: 'ETH-USDT' })
  })

  test('two devices that each made one end up with both', async () => {
    change(laptop, 'custom-workspaces', saved([workspace('w1')]))
    change(desktop, 'custom-workspaces', saved([workspace('w2')]))
    await sync(laptop)
    await sync(desktop)
    await sync(laptop)
    expect(namesOn(laptop).sort()).toEqual(['w1', 'w2'])
    expect(namesOn(desktop).sort()).toEqual(['w1', 'w2'])
  })

  test('deleted on one device, it does not come back from the other', async () => {
    change(
      laptop,
      'custom-workspaces',
      saved([workspace('w1'), workspace('w2')]),
    )
    change(laptop, 'workspace.w1.layout', board('w1-arranged'))
    await sync(laptop)
    await sync(desktop)

    change(desktop, 'custom-workspaces', saved([workspace('w2')]))
    desktop.data.delete('pairlens:workspace.w1.layout')
    await sync(desktop)
    await sync(laptop)
    await sync(desktop)
    expect(namesOn(laptop)).toEqual(['w2'])
    expect(namesOn(desktop)).toEqual(['w2'])
    expect(laptop.read('workspace.w1.layout')).toBeUndefined()
  })

  test('renamed on both: the later name', async () => {
    change(laptop, 'custom-workspaces', saved([workspace('w1')]))
    await sync(laptop)
    await sync(desktop)
    change(
      laptop,
      'custom-workspaces',
      saved([workspace('w1', { name: 'later', updatedAt: 30 })]),
    )
    change(
      desktop,
      'custom-workspaces',
      saved([workspace('w1', { name: 'earlier', updatedAt: 20 })]),
    )
    await sync(laptop)
    await sync(desktop)
    await sync(laptop)
    expect([...namesOn(laptop), ...namesOn(desktop)]).toEqual([
      'later',
      'later',
    ])
  })
})

describe('drawings and indicators', () => {
  const drawings = 'terminal.drawings'

  test('drawn on two devices, both have both', async () => {
    laptop.write(drawings, { 'BTC-USDT': [line('a')] })
    desktop.write(drawings, {
      'BTC-USDT': [line('b')],
      'ETH-USDT': [line('c')],
    })
    await sync(laptop)
    await sync(desktop)
    await sync(laptop)
    const all = {
      'BTC-USDT': [line('a'), line('b')],
      'ETH-USDT': [line('c')],
    }
    expect(desktop.read(drawings)).toEqual(all)
    expect(laptop.read(drawings)).toEqual(all)
  })

  test('a deleted line does not come back', async () => {
    laptop.write(drawings, { 'BTC-USDT': [line('a'), line('b')] })
    await sync(laptop)
    await sync(desktop)
    desktop.write(drawings, { 'BTC-USDT': [line('b')] })
    await sync(desktop)
    await sync(laptop)
    expect(laptop.read(drawings)).toEqual({ 'BTC-USDT': [line('b')] })
    laptop.write(drawings, {})
    await sync(laptop)
    await sync(desktop)
    expect(desktop.read(drawings)).toEqual({})
  })

  test('the order somebody put them in goes along', async () => {
    const behind = (id: string) => ({ ...line(id), behindSeries: true })
    laptop.write(drawings, { 'BTC-USDT': [line('a'), line('b')] })
    await sync(laptop)
    await sync(desktop)
    laptop.write(drawings, { 'BTC-USDT': [behind('b'), line('a')] })
    await sync(laptop)
    // A line it did not know of goes under what it has, and moves nothing.
    desktop.write(drawings, { 'BTC-USDT': [line('a'), line('b'), line('c')] })
    await sync(desktop)
    await sync(laptop)
    expect(laptop.read(drawings)).toEqual(desktop.read(drawings))
    laptop.write(drawings, { 'BTC-USDT': [line('c'), behind('b'), line('a')] })
    await sync(laptop)
    await sync(desktop)
    expect(desktop.read(drawings)).toEqual({
      'BTC-USDT': [line('c'), behind('b'), line('a')],
    })
  })

  test('a new device with empty charts does not empty the account', async () => {
    laptop.write(drawings, { 'BTC-USDT': [line('a')] })
    laptop.write('terminal.indicators', { 'BTC-USDT': [{ type: 'ema' }] })
    await sync(laptop)
    desktop.write(drawings, {})
    await sync(desktop)
    expect(desktop.read(drawings)).toEqual({ 'BTC-USDT': [line('a')] })
    expect(desktop.read('terminal.indicators')).toEqual({
      'BTC-USDT': [{ type: 'ema' }],
    })
  })
})

describe('coming from 0.12, which sent and never read', () => {
  beforeEach(() => {
    const row = (panels: unknown) => ({ panels, updatedAt: 5 })
    server.boards.set('terminal-layout', row(board('old')))
    server.boards.set('discovery-layout', row(spotDefault))
    server.boards.set('custom-workspaces', row(saved([workspace('w1')])))
    server.boards.set('w1-layout', row(board('w1-arranged')))
    server.boards.set('vars-w1', row({ pair: 'ETH-USDT' }))
    server.charts.set('_all', {
      drawings: { 'BTC-USDT': [line('a')] },
      indicators: {},
      settings: {},
    })
  })

  test('a new device gets what the old rows still hold', async () => {
    await sync(desktop)
    expect(desktop.read(SPOT)).toEqual(board('old'))
    expect(namesOn(desktop)).toEqual(['w1'])
    expect(desktop.read('workspace.w1.layout')).toEqual(board('w1-arranged'))
    expect(desktop.read('workspace-vars:w1')).toEqual({ pair: 'ETH-USDT' })
    expect(desktop.read('terminal.drawings')).toEqual({
      'BTC-USDT': [line('a')],
    })
  })

  test('an update takes no board away, and the next change is on both', async () => {
    change(laptop, SPOT, board('laptop'))
    change(desktop, SPOT, board('desktop'))
    const updated = { syncedBefore: true }
    expect(await sync(laptop, updated)).toEqual({})
    expect(await sync(desktop, updated)).toEqual({})
    await sync(laptop)
    expect(laptop.read(SPOT)).toEqual(board('laptop'))
    expect(desktop.read(SPOT)).toEqual(board('desktop'))

    change(desktop, SPOT, board('next'))
    await sync(desktop)
    await sync(laptop)
    expect(laptop.read(SPOT)).toEqual(board('next'))
  })

  test('what the old rows hold is read once', async () => {
    await sync(laptop)
    change(laptop, 'custom-workspaces', saved([]))
    await sync(laptop)
    await sync(desktop)
    expect(desktop.read('custom-workspaces')).toBeUndefined()
  })
})

describe('when something is in the way', () => {
  test('a server that takes no writes: nothing is lost, and it goes later', async () => {
    change(laptop, SPOT, board('mine'))
    await sync(laptop)
    server.takesWrites = false
    change(laptop, SPOT, board('offline'))
    await expect(sync(laptop)).rejects.toThrow('503')
    await expect(sync(laptop)).rejects.toThrow('503')
    expect(laptop.read(SPOT)).toEqual(board('offline'))

    server.takesWrites = true
    await sync(laptop)
    await sync(desktop)
    expect(desktop.read(SPOT)).toEqual(board('offline'))
  })

  test('no room here: nothing here changes and nothing there is deleted', async () => {
    change(laptop, 'custom-workspaces', saved([workspace('w1')]))
    await sync(laptop)
    desktop.room = 50
    await expect(sync(desktop)).rejects.toThrow('no room')
    expect(desktop.read('custom-workspaces')).toBeUndefined()

    desktop.room = Infinity
    await sync(desktop)
    expect(namesOn(desktop)).toEqual(['w1'])
  })

  test('an account that lost its data gets it back from a device', async () => {
    change(laptop, SPOT, board('mine'))
    laptop.write('terminal.drawings', { 'BTC-USDT': [line('a')] })
    await sync(laptop)
    server = new Server()
    await sync(laptop)
    await sync(desktop)
    expect(laptop.read(SPOT)).toEqual(board('mine'))
    expect(desktop.read(SPOT)).toEqual(board('mine'))
    expect(desktop.read('terminal.drawings')).toEqual({
      'BTC-USDT': [line('a')],
    })
  })

  test('somebody else signs in: nothing of theirs is deleted', async () => {
    change(laptop, 'custom-workspaces', saved([workspace('w1')]))
    await sync(laptop)
    const first = server

    server = new Server()
    change(desktop, 'custom-workspaces', saved([workspace('w2')]))
    await sync(desktop, { user: 'user-2' })
    await sync(laptop, { user: 'user-2' })
    expect(namesOn(laptop).sort()).toEqual(['w1', 'w2'])

    // And back: the first account did not hear of w2 and has not deleted it.
    server = first
    await sync(laptop)
    expect(namesOn(laptop).sort()).toEqual(['w1', 'w2'])
  })

  test('a newer version keeps something this one cannot read', async () => {
    const later = { value: { version: 2 }, at: 9 }
    server.boards.set('boards', {
      panels: { version: 1, items: { [SPOT]: later, 'something:new': later } },
      updatedAt: 9,
    })
    change(laptop, SPOT, board('mine'))
    change(laptop, 'terminal.layout.dex', board('dex'))
    await sync(laptop)
    expect(laptop.read(SPOT)).toEqual(board('mine'))
    const { items } = server.boards.get('boards')?.panels as { items: Items }
    expect(items[SPOT]).toEqual(later)
    expect(items['something:new']).toEqual(later)
    expect(Object.keys(items)).toContain('terminal.layout.dex')
  })

  test('a document of a later version is left alone', async () => {
    server.boards.set('boards', { panels: { version: 2 }, updatedAt: 9 })
    change(laptop, SPOT, board('mine'))
    await expect(sync(laptop)).rejects.toThrow('version 2')
    expect(server.puts).toBe(0)
  })

  test('switched off while the account was answering: nothing moves', async () => {
    change(laptop, SPOT, board('mine'))
    await sync(laptop)
    let asked = 0
    await sync(desktop, { allowed: () => ++asked % 2 === 1 })
    expect(desktop.read(SPOT)).toBeUndefined()
  })
})
