// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, it } from 'bun:test'
import { readOrder } from '../order-request'
import type { OrderRules } from '../order-request'

const RULES: OrderRules = {
  venue: 'Somewhere',
  market: 'somewhere',
  account: 'live',
  accounts: 1,
  units: () => ['base_ccy', 'quote_ccy'],
  options: ['trigger', 'reduceOnly', 'leverage'],
}

const ORDER = {
  action: 'place',
  market: 'somewhere',
  pair: 'BTC-USDT',
  side: 'buy',
  type: 'market',
  size: '0.01',
  tgtCcy: 'base_ccy',
  mode: 'live',
}

const read = (
  change: Record<string, unknown>,
  rules: Partial<OrderRules> = {},
) => readOrder({ ...ORDER, ...change }, { ...RULES, ...rules })

describe('an order that says everything', () => {
  it('comes back as it was', () => {
    const { action: _, ...order } = ORDER
    expect(read({})).toEqual({ order } as never)
  })

  it('takes numbers for numbers', () => {
    const limit = { type: 'limit', size: 0.01, price: 60000 }
    expect(read(limit)).toMatchObject({
      order: { size: '0.01', price: '60000' },
    })
  })

  it('has the mode of the account', () => {
    expect(read({}, { account: 'paper' })).toMatchObject({
      order: { mode: 'paper' },
    })
  })

  it('may leave a switch off that this exchange does not have', () => {
    const order = read({ extendedHours: false })
    expect(order).not.toHaveProperty('refused')
    expect(order).not.toHaveProperty('order.extendedHours')
  })

  it('keeps its trigger, reduce-only and leverage', () => {
    const terms = {
      trigger: { triggerPrice: '57000', triggerType: 'sl' },
      reduceOnly: true,
      leverage: 3,
    }
    expect(read(terms)).toMatchObject({ order: terms })
  })
})

describe('an order somebody would have to guess about', () => {
  const unclear: Array<[string, Record<string, unknown>, RegExp]> = [
    ['no mode', { mode: undefined }, /paper or live/],
    ['a mode nobody knows', { mode: 'Paper' }, /paper or live/],
    ['paper on a live account', { mode: 'paper' }, /trades live/],
    ['no exchange', { market: undefined }, /which exchange/],
    ['another exchange', { market: 'elsewhere' }, /is for elsewhere/],
    ['an action nobody knows', { action: 'replace' }, /'replace'/],
    ['no pair', { pair: '' }, /what to trade/],
    ['no side', { side: undefined }, /buy or a sell/],
    ['a type nobody knows', { type: 'stop' }, /'stop'/],
    ['no size', { size: undefined }, /size above zero/],
    ['a size of nothing', { size: '' }, /size above zero/],
    ['a size below zero', { size: '-1' }, /size above zero/],
    ['no unit', { tgtCcy: undefined }, /what its size of 0.01 counts/],
    ['a unit it does not take', { tgtCcy: 'contracts' }, /it is in contracts/],
    ['a limit without a price', { type: 'limit' }, /limit price/],
    ['a price on a market order', { price: '60000' }, /takes no price/],
    ['a price of zero', { type: 'limit', price: '0' }, /price of '0'/],
    ['half a trigger', { trigger: { triggerPrice: '1' } }, /cannot be read/],
    ['a trigger of null', { trigger: null }, /cannot be read/],
    ['leverage in words', { leverage: '3x' }, /'3x' cannot be set/],
    ['reduce-only in words', { reduceOnly: 'yes' }, /on or off/],
    ['an option it does not have', { extendedHours: true }, /'extendedHours'/],
    ['a field nobody knows', { reduce_only: true }, /'reduce_only'/],
  ]

  it.each(unclear)('is refused: %s', (_, change, reason) => {
    const { refused } = read(change) as { refused: { error: string } }
    expect(refused).toMatchObject({ success: false })
    expect(refused.error).toMatch(reason)
    expect(refused.error).toEndWith('Nothing was sent.')
  })

  it('is refused when it could be for either of two accounts', () => {
    const two = { accounts: 2 }
    expect(read({}, two)).toMatchObject({ refused: { success: false } })
    expect(read({ credentialId: 'mine' }, two)).toHaveProperty('order')
    expect(read({ walletId: 'mine' }, two)).toHaveProperty('order')
  })
})
