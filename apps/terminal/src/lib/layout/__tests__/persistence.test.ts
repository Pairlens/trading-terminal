// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Which saves of a board are news. Every one that is goes to the account and
 * from there to the other devices, over the board they have.
 */
import { afterAll, afterEach, beforeEach, expect, test } from 'bun:test'

import type { TerminalLayout } from '../types'

const backing = new Map<string, string>()
const previousStorage = globalThis.localStorage as Storage | undefined
globalThis.localStorage = {
  getItem: (key) => backing.get(key) ?? null,
  setItem: (key, value) => void backing.set(key, value),
  removeItem: (key) => void backing.delete(key),
  clear: () => backing.clear(),
  key: (index) => [...backing.keys()][index] ?? null,
  get length() {
    return backing.size
  },
}
afterAll(() => {
  if (previousStorage) globalThis.localStorage = previousStorage
})

const { saveFirstLayout, saveLayout } = await import('../persistence')
const { onWrite } = await import('@/lib/sync/sync-channel')

const KEY = 'pairlens:terminal.layout'
let told: Array<string> = []
let stop = () => {}

beforeEach(() => {
  backing.clear()
  told = []
  stop = onWrite((key) => told.push(key))
})
afterEach(() => stop())

const board = ({
  width = 60,
  open = 0,
  view,
}: {
  width?: number
  open?: number
  view?: string
} = {}): TerminalLayout => ({
  version: 1,
  columns: [
    {
      id: 'left',
      widthPercent: width,
      cells: [
        {
          id: 'cell',
          heightPercent: 100,
          activeTabIndex: open,
          panes: [
            { id: 'a', type: 'chart' },
            {
              id: 'b',
              type: 'movers',
              ...(view ? { overrides: { view } } : {}),
            },
          ],
        },
      ],
    },
    { id: 'right', widthPercent: 100 - width, cells: [] },
  ],
})

test('the first save is the board it opened with', () => {
  saveLayout(board(), KEY)
  saveLayout(board(), KEY)
  expect(told).toEqual([])
  expect(backing.has(KEY)).toBe(true)
})

test('it is there from the start, so the first change is news', () => {
  saveFirstLayout(board(), KEY)
  saveFirstLayout(board({ width: 80 }), KEY)
  expect(JSON.parse(backing.get(KEY) ?? '')).toEqual(board())
  saveLayout(board({ width: 70 }), KEY)
  expect(told).toEqual(['terminal.layout'])
})

test('opening a tab, on the board or in a panel, is saved here only', () => {
  saveLayout(board(), KEY)
  saveLayout(board({ open: 1 }), KEY)
  saveLayout(board({ open: 1, view: 'losers' }), KEY)
  expect(told).toEqual([])
  expect(JSON.parse(backing.get(KEY) ?? '')).toEqual(
    board({ open: 1, view: 'losers' }),
  )
})

test('moving, sizing or adding something is news', () => {
  saveLayout(board(), KEY)
  saveLayout(board({ width: 70 }), KEY)
  expect(told).toEqual(['terminal.layout'])
})
