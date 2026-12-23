// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { useMessagesStore } from '../messages-store'
import {
  clearOrderTrouble,
  orderTrouble,
  sayFill,
  startFillMessages,
} from '../order-messages'
import type { OrderEvent } from '@/stores/order-events-store'

import i18n from '@/lib/i18n'
import { upsertOrderEvent } from '@/stores/order-events-store'

const order = (over: Partial<OrderEvent>): OrderEvent => ({
  orderId: crypto.randomUUID(),
  market: 'okx',
  pair: 'BTC-USDT',
  side: 'buy',
  type: 'limit',
  size: '0.05',
  price: '47300',
  fillSize: '0.05',
  avgPrice: '47300',
  mode: 'live',
  status: 'filled',
  fee: '0',
  feeCcy: 'USDT',
  ts: Date.now(),
  ...over,
})

const open = () =>
  useMessagesStore.getState().messages.filter((m) => !m.leaving)

let stop: (() => void) | undefined
beforeEach(async () => {
  await i18n.changeLanguage('en')
  useMessagesStore.setState({ messages: [] })
})
afterEach(() => {
  stop?.()
  stop = undefined
})

describe('a fill', () => {
  test('says what, where and for how much', () => {
    sayFill(order({}))
    expect(open()[0]).toMatchObject({
      look: 'buy',
      title: 'Bought 0.05 BTC',
      value: '2,365.00 USDT',
      home: 'pane:positions',
    })
    expect(open()[0].detail).toContain('OKX')
  })

  test('is red when it was a sale', () => {
    sayFill(order({ side: 'sell' }))
    expect(open()[0]).toMatchObject({ look: 'sell', title: 'Sold 0.05 BTC' })
  })

  test('on paper wears neither colour and says so', () => {
    sayFill(order({ mode: 'paper' }))
    expect(open()[0].look).toBe('note')
    expect(open()[0].detail).toContain('Paper order')
  })

  test('of a perpetual counts contracts, and never prices them as coins', () => {
    sayFill(order({ pair: 'BTC-USDT-USDT', fillSize: '3' }))
    expect(open()[0]).toMatchObject({ title: 'Bought 3 contracts' })
    expect(open()[0].detail).toContain('BTC-USDT')
    expect(open()[0].value).toBeUndefined()
  })
})

describe('watching', () => {
  test('says a waiting order filled, once', () => {
    stop = startFillMessages()
    const waiting = order({ status: 'live' })
    upsertOrderEvent(waiting)
    expect(open()).toHaveLength(0)
    upsertOrderEvent({ ...waiting, status: 'filled' })
    upsertOrderEvent({ ...waiting, status: 'filled', ts: Date.now() + 1 })
    expect(open()).toHaveLength(1)
  })

  test('is quiet about history, market orders and cancelled ones', () => {
    stop = startFillMessages()
    upsertOrderEvent(order({ status: 'filled' }))
    const market = order({ type: 'market', status: 'live' })
    upsertOrderEvent(market)
    upsertOrderEvent({ ...market, status: 'filled' })
    const dropped = order({ status: 'live' })
    upsertOrderEvent(dropped)
    upsertOrderEvent({ ...dropped, status: 'cancelled' })
    expect(open()).toHaveLength(0)
  })
})

describe('trouble', () => {
  test('waits for you, one at a time, until the next try', () => {
    orderTrouble('Order rejected', 'Insufficient balance')
    orderTrouble('Order failed', 'Timed out')
    expect(open()).toHaveLength(1)
    expect(open()[0]).toMatchObject({
      title: 'Order failed',
      needsYou: true,
      stays: true,
    })
    clearOrderTrouble()
    expect(open()).toHaveLength(0)
  })
})
