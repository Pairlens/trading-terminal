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
  const today = discoveryWorkspaceFor('perp').defaultPreset

  test('give way to the default of today', () => {
    kept.set(KEY, JSON.stringify(oldPerps()))
    expect(layoutShape(loadLayout(KEY, today))).toBe(layoutShape(today))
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
      expect(loadLayout(KEY, today)).toEqual(board)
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
