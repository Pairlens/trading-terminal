// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { afterAll, beforeEach, expect, test } from 'bun:test'

import type { DrawingObject } from '@pairlens/fast-financial-charts/types'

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

const { loadDrawingsForKey, saveDrawingsForKey, withUnsavedDrawings } =
  await import('../saved-drawings')
const { onWrite } = await import('../sync/sync-channel')

const line = (id: string, price = 1): DrawingObject =>
  ({ id, type: 'line', points: [{ time: 1, price }] }) as never

beforeEach(() => backing.clear())

test('a chart that opens and saves what it read tells nobody', () => {
  const told: Array<string> = []
  const stop = onWrite((key) => told.push(key))
  saveDrawingsForKey('BTC-USDT', [])
  saveDrawingsForKey('BTC-USDT', [line('a')])
  saveDrawingsForKey('BTC-USDT', loadDrawingsForKey('BTC-USDT'))
  stop()
  expect(told).toEqual(['terminal.drawings'])
})

test('a line that is not saved yet stays when others arrive', () => {
  const saved = [line('a'), line('b')]
  expect(withUnsavedDrawings(saved, undefined)).toEqual(saved)
  expect(withUnsavedDrawings(saved, [line('b', 2), line('c')])).toEqual([
    line('a'),
    line('b', 2),
    line('c'),
  ])
})
