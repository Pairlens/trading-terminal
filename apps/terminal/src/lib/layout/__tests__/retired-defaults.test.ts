// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { INSTRUMENT_CLASSES } from '@pairlens/shared/market-ref'
import { loadLayout } from '../persistence'
import { isRetiredDefault, layoutShape } from '../retired-defaults'
import { discoveryWorkspaceFor } from '../workspaces/discovery-workspace'
import { pairWorkspaceFor } from '../workspaces/pair-workspace'
import type { TerminalLayout } from '../types'

const KEY = 'pairlens:discovery.layout.perp'

/** Discovery's perps board up to 0.9.0, as a profile saved it. */
function oldPerps(): TerminalLayout {
  const cell = (id: string, heightPercent: number, type: string) => ({
    id,
    heightPercent,
    activeTabIndex: 0,
    panes: [{ id: `${id}-pane`, type }],
  })
  return {
    version: 1,
    columns: [
      {
        id: 'left',
        widthPercent: 62,
        cells: [
          cell('a', 60, 'funding-matrix'),
          cell('b', 40, 'basis-monitor'),
        ],
      },
      {
        id: 'right',
        widthPercent: 38,
        cells: [
          cell('c', 56, 'open-interest'),
          cell('d', 44, 'funding-extremes'),
        ],
      },
    ],
  }
}

const kept = new Map<string, string>()
const original = globalThis.localStorage

beforeEach(() => {
  kept.clear()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => kept.set(key, value),
      removeItem: (key: string) => kept.delete(key),
    },
  })
})

afterEach(() => {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: original,
  })
})

describe('boards nobody arranged', () => {
  const perp = discoveryWorkspaceFor('perp')
  const today = perp.defaultPreset

  test('give way to the default of today', () => {
    kept.set(KEY, JSON.stringify(oldPerps()))
    expect(layoutShape(loadLayout(perp))).toBe(layoutShape(today))
  })

  test('whichever tab was open, and however the widths were rounded', () => {
    const board = oldPerps()
    board.columns[0].widthPercent = 62.0000001
    board.columns[0].cells[0].activeTabIndex = 1
    expect(isRetiredDefault(KEY, board)).toBe(true)
  })

  test('but a board with one panel resized, moved or added stays', () => {
    const resized = oldPerps()
    resized.columns[0].widthPercent = 58
    resized.columns[1].widthPercent = 42
    const moved = oldPerps()
    moved.columns[1].cells.reverse()
    const added = oldPerps()
    added.columns[0].cells[0].panes.push({ id: 'news', type: 'news' })
    for (const board of [resized, moved, added]) {
      kept.set(KEY, JSON.stringify(board))
      expect(loadLayout(perp)).toEqual(board)
    }
  })

  test('and so does one with a panel pinned to a market', () => {
    const board = oldPerps()
    board.columns[0].cells[0].panes[0].overrides = {
      'active-pair': { pairKey: 'BTC-USDT-USDT', market: 'bybit-futures' },
    }
    expect(isRetiredDefault(KEY, board)).toBe(false)
  })

  test('the same shape under another key is somebody’s own', () => {
    expect(isRetiredDefault('pairlens:workspace.mine', oldPerps())).toBe(false)
  })
})

test('no default of today is on the retired list', () => {
  for (const cls of INSTRUMENT_CLASSES) {
    for (const workspace of [
      pairWorkspaceFor(cls),
      discoveryWorkspaceFor(cls),
    ]) {
      expect([
        workspace.storageKey,
        isRetiredDefault(workspace.storageKey, workspace.defaultPreset),
      ]).toEqual([workspace.storageKey, false])
    }
  }
})

describe('an ultrawide window', () => {
  const spot = discoveryWorkspaceFor('spot')
  const wide = spot.widePreset!
  const realWindow = globalThis.window as typeof globalThis.window | undefined

  const at = (innerWidth: number) =>
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: { ...realWindow, innerWidth },
    })

  afterEach(() => {
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: realWindow,
    })
  })

  test('opens on the board made for it', () => {
    at(3440)
    expect(layoutShape(loadLayout(spot))).toBe(layoutShape(wide))
    at(1440)
    expect(layoutShape(loadLayout(spot))).toBe(layoutShape(spot.defaultPreset))
  })

  test('and a board nobody arranged goes with the profile between screens', () => {
    const looked = structuredClone(wide)
    looked.columns[1].cells[0].panes[0].overrides = { view: 'volume' }
    kept.set(spot.storageKey, JSON.stringify(looked))
    at(1440)
    expect(layoutShape(loadLayout(spot))).toBe(layoutShape(spot.defaultPreset))
    kept.set(spot.storageKey, JSON.stringify(spot.defaultPreset))
    at(3440)
    expect(layoutShape(loadLayout(spot))).toBe(layoutShape(wide))
  })

  test('but one that was arranged stays on both', () => {
    const mine = structuredClone(wide)
    mine.columns[3].cells[0].panes[0].type = 'chart'
    kept.set(spot.storageKey, JSON.stringify(mine))
    for (const width of [1440, 3440]) {
      at(width)
      expect(loadLayout(spot)).toEqual(mine)
    }
  })

  test('has no panel narrower than the one it was drawn for', () => {
    for (const workspace of [spot, pairWorkspaceFor('spot')]) {
      const total = workspace.widePreset!.columns.reduce(
        (sum, column) => sum + column.widthPercent,
        0,
      )
      expect(total).toBeCloseTo(100, 5)
      for (const column of workspace.widePreset!.columns) {
        expect((column.widthPercent / 100) * 3440).toBeGreaterThan(330)
      }
    }
  })
})
