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

describe('a stop loss and a take profit in one order', () => {
  const both = {
    side: 'sell',
    bracket: { stopPrice: '57000', targetPrice: 63000 },
  }
  const brackets: Partial<OrderRules> = { options: ['trigger', 'bracket'] }

  it('comes through whole', () => {
    expect(read(both, brackets)).toMatchObject({
      order: { bracket: { stopPrice: '57000', targetPrice: '63000' } },
    })
  })

  it('counts coins like any order that waits', () => {
    let shape: unknown
    read(both, {
      ...brackets,
      units: (order) => {
        shape = order
        return ['base_ccy']
      },
    })
    expect(shape).toEqual({ side: 'sell', type: 'market', trigger: true })
  })

  it('is refused rather than sent as a sale at market', () => {
    const wrong: Array<[Record<string, unknown>, RegExp]> = [
      [{ bracket: { targetPrice: '63000' } }, /cannot be read/],
      [{ bracket: { stopPrice: '', targetPrice: '63000' } }, /cannot be read/],
      [
        { bracket: { stopPrice: '63000', targetPrice: '57000' } },
        /cannot be read/,
      ],
      [{ bracket: null }, /cannot be read/],
      [{ side: 'buy' }, /only sell/],
      [{ type: 'limit', price: '60000' }, /only sell/],
      [
        { trigger: { triggerPrice: '57000', triggerType: 'sl' } },
        /no other price/,
      ],
    ]
    for (const [change, why] of wrong) {
      const answer = read({ ...both, ...change }, brackets)
      expect('refused' in answer && answer.refused.error).toMatch(why)
    }
    const elsewhere = read(both)
    expect('refused' in elsewhere && elsewhere.refused.error).toMatch(
      /cannot act on 'bracket'/,
    )
  })
})

describe('exits that go along with the order that opens', () => {
  const exits = { stopPrice: '57000', targetPrice: 63000 }
  const takes: Partial<OrderRules> = { options: ['trigger', 'exits'] }
  const limit = { type: 'limit', price: '60000' }

  it('come through, both or one of them', () => {
    const both = { stopPrice: '57000', targetPrice: '63000' }
    expect(read({ exits }, takes)).toMatchObject({ order: { exits: both } })
    expect(read({ ...limit, exits }, takes)).toMatchObject({
      order: { exits: both },
    })
    const one = read({ exits: { targetPrice: '63000' } }, takes)
    expect(one).toMatchObject({ order: { exits: { targetPrice: '63000' } } })
    expect(one).not.toHaveProperty('order.exits.stopPrice')
  })

  it('stand the other way up for a sell', () => {
    const short = { stopPrice: '63000', targetPrice: '57000' }
    const order = { ...limit, side: 'sell', exits: short }
    expect(read(order, takes)).toMatchObject({ order: { exits: short } })
  })

  it('are refused rather than left out', () => {
    const wrong: Array<[Record<string, unknown>, RegExp]> = [
      [{ exits: null }, /cannot be read/],
      [{ exits: {} }, /cannot be read/],
      [{ exits: { stopPrice: '' } }, /cannot be read/],
      [{ exits: { stopPrice: '57000', targetPrice: '0' } }, /cannot be read/],
      [{ exits: { stopPrice: 63000, targetPrice: 57000 } }, /below its price/],
      [{ ...limit, exits: { stopPrice: '60000' } }, /below its price/],
      [{ ...limit, exits: { targetPrice: '59000' } }, /below its price/],
      [{ ...limit, side: 'sell', exits }, /above its price/],
      [
        { exits, trigger: { triggerPrice: '57000', triggerType: 'sl' } },
        /closes something/,
      ],
      [{ exits, reduceOnly: true }, /closes something/],
    ]
    for (const [change, why] of wrong) {
      const answer = read(change, {
        options: ['trigger', 'exits', 'reduceOnly'],
      })
      expect('refused' in answer && answer.refused.error).toMatch(why)
    }
    const elsewhere = read({ exits })
    expect('refused' in elsewhere && elsewhere.refused.error).toMatch(
      /cannot act on 'exits'/,
    )
  })
})
