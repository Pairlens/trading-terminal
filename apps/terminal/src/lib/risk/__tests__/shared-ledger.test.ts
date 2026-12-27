// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { afterEach, expect, test } from 'bun:test'
import { openSharedLedger } from '../shared-ledger'

const open: Array<ReturnType<typeof openSharedLedger>> = []
const openWindow = (answerMs?: number) => {
  const ledger = openSharedLedger(answerMs)
  open.push(ledger)
  return ledger
}
/** Messages between windows take a moment. */
const heard = () => Bun.sleep(30)

afterEach(() => {
  for (const ledger of open.splice(0)) ledger.close()
})

test('a window that opens later knows what was paid before', async () => {
  const first = openWindow()
  await Bun.sleep(2)
  first.applyFill('b1', 'BTC-USDT', 'buy', 1, 100)
  const second = openWindow()
  await heard()
  // The first one is closed, and the loss is still seen.
  first.close()
  expect(second.applyFill('s1', 'BTC-USDT', 'sell', 1, 90)).toEqual({
    realized: -10,
    cost: 100,
  })
})

test('what it heard while it asked counts once', async () => {
  const first = openWindow()
  await Bun.sleep(2)
  first.applyFill('b1', 'BTC-USDT', 'buy', 1, 100)
  const second = openWindow()
  // Both hear of the next one, the second before it got its answer.
  second.applyFill('b2', 'BTC-USDT', 'buy', 1, 200)
  first.applyFill('b2', 'BTC-USDT', 'buy', 1, 200)
  await heard()
  const sale = ['s1', 'BTC-USDT', 'sell', 2, 150] as const
  expect(second.applyFill(...sale)).toEqual({ realized: 0, cost: 300 })
  expect(first.applyFill(...sale)).toEqual({ realized: 0, cost: 300 })
})

test('it hands on what it was told', async () => {
  const first = openWindow()
  await Bun.sleep(2)
  first.applyFill('b1', 'BTC-USDT', 'buy', 1, 100)
  openWindow()
  await heard()
  first.close()
  const third = openWindow()
  await heard()
  const { realized } = third.applyFill('s1', 'BTC-USDT', 'sell', 1, 90)
  expect(realized).toBe(-10)
})

test('one that was first does not take over from a later one', async () => {
  const first = openWindow()
  first.applyFill('b1', 'BTC-USDT', 'buy', 1, 100)
  await Bun.sleep(2)
  openWindow()
  await heard()
  expect(first.applyFill('s1', 'BTC-USDT', 'sell', 1, 90).realized).toBe(-10)
})
