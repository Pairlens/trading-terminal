// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/** Orders from the caller to the request, and whatever comes back. */
import { afterEach, describe, expect, it } from 'bun:test'
import { createAccount } from '../core/account'
import { createExchange } from '../core/exchange'
import { ExchangeError } from '../errors'
import {
  FakeNet,
  market,
  pretend,
  pretendAccount,
  until,
  wait,
} from './pretend'
import type { Account, AccountDeps } from '../core/account'
import type { Exchange } from '../core/exchange'
import type { AccountFile } from '../format'
import type { AccountOrder, Balance, Market, Order } from '../types'

let open: Exchange | null = null
afterEach(() => open?.close())

const A = market('A', {
  kind: 'perp',
  settle: 'USD',
  contractSize: 0.01,
  size: { step: '1' },
})

function start(more: Partial<AccountFile> = {}, list: Array<Market> = [A]) {
  const net = new FakeNet().answer('/markets', list)
  const exchange = createExchange(pretend({ account: pretendAccount(more) }), {
    network: net.network,
  })
  open = exchange
  const account = exchange.connect({ key: { word: 'secret' } })
  const placed = () =>
    net.sent
      .filter(({ url }) => url.includes('/place'))
      .map(({ body }) => JSON.parse(body))
  return { net, exchange, account, placed }
}

const limit = (more: object = {}): Order => ({
  id: '1',
  mode: 'live',
  market: A,
  side: 'buy',
  type: 'limit',
  size: { coins: '0.05' },
  price: '10.1',
  ...more,
})

const atMarket = (more: object = {}): Order => {
  const { price: _, ...order } = limit() as { price: string }
  return { ...order, type: 'market', ...more } as unknown as Order
}

const why = async (account: Account, order: Order): Promise<string> => {
  const answer = await account.placeOrder(order)
  return answer.state === 'refused' ? answer.error.message : answer.state
}

describe('an order', () => {
  it('leaves as it was asked for, signed, in what the exchange counts', async () => {
    const { net, account, placed } = start()
    net.answer('/place', { id: '77' })
    expect(await account.placeOrder(limit({ postOnly: true }))).toEqual({
      state: 'accepted',
      id: '77',
      filled: null,
      averagePrice: null,
      butNot: null,
    })
    expect(placed()).toEqual([
      {
        id: 'own-1',
        at: expect.any(Number),
        market: 'AUSD',
        side: 'buy',
        type: 'limit',
        size: '5',
        isMoney: false,
        price: '10.1',
        worth: null,
        gets: null,
        postOnly: true,
        reduceOnly: false,
        trigger: null,
        otherTrigger: null,
        exits: [],
        leverage: null,
      },
    ])
    expect(net.sent.at(-1)?.headers.Signed).toMatch(/^secret at \d{13}$/)
  })

  it('goes out once for each time, alike or not, and no two share a moment', async () => {
    const { net, account } = start()
    net.answer('/place', { id: '77' })
    await Promise.all([1, 2, 3].map(() => account.placeOrder(limit())))
    const signed = net.sent
      .filter(({ url }) => url.includes('/place'))
      .map(({ headers }) => headers.Signed)
    expect(new Set(signed).size).toBe(3)
  })

  it('takes a stop and a target along', async () => {
    const { net, account, placed } = start({
      worstPrice: { market: 0.05, trigger: 0.1 },
    })
    net.answer('/place', { id: '77', butNot: 'No stop here' })
    const answer = await account.placeOrder(
      limit({ exits: { stop: '9', target: '12' } }),
    )
    expect(answer).toMatchObject({ butNot: 'No stop here' })
    expect(placed()[0].exits).toEqual([
      { kind: 'target', trigger: '12', price: '10.8' },
      { kind: 'stop', trigger: '9', price: '8.1' },
    ])
  })

  it('at market gets the worst price it may fill at from the book', async () => {
    const { net, account, placed } = start({
      worstPrice: { market: 0.05, trigger: 0.1 },
    })
    net
      .answer('/place', { id: '77' })
      .answer('/book', { bids: [[9.9, 1]], asks: [[10.1, 1]] })
    const stop = { kind: 'stop', price: '9' }
    await account.placeOrder(atMarket())
    await account.placeOrder(atMarket({ side: 'sell' }))
    await account.placeOrder(atMarket({ side: 'sell', trigger: stop }))
    expect(placed().map(({ price }) => price)).toEqual(['10.5', '9.5', '8.1'])
  })

  it('with a trigger is held to the price where only that is told (Bitget)', async () => {
    const { net, account, placed } = start({ triggersByPrice: true })
    net
      .answer('/place', { id: '77' })
      .answer('/book', { bids: [[9.9, 1]], asks: [[10.1, 1]] })
    const send = (side: string, kind: string, price: string) =>
      why(account, atMarket({ side, trigger: { kind, price } }))
    expect(await send('sell', 'stop', '9')).toBe('accepted')
    expect(await send('sell', 'target', '11')).toBe('accepted')
    expect(await send('buy', 'stop', '11')).toBe('accepted')
    expect(await send('buy', 'target', '9')).toBe('accepted')
    expect(placed()).toHaveLength(4)
    const past = 'The price of AUSD is 10 and past 11 already'
    expect(await send('sell', 'stop', '11')).toBe(past)
    expect(await send('buy', 'target', '11')).toBe(past)
    net.answer('/book', { bids: [], asks: [] })
    expect(await send('sell', 'stop', '9')).toBe(
      'Nobody trades AUSD right now, so no trigger can be set',
    )
    expect(placed()).toHaveLength(4)
  })

  it('has a worst price only where its file needs one', async () => {
    const { net, account, placed } = start({
      worstPrice: {
        market: 0.05,
        trigger: 0.1,
        for: ({ side }) => side === 'buy',
      },
    })
    net
      .answer('/place', { id: '77' })
      .answer('/book', { bids: [[9.9, 1]], asks: [[10.1, 1]] })
    await account.placeOrder(atMarket())
    await account.placeOrder(atMarket({ side: 'sell' }))
    expect(placed().map(({ price }) => price)).toEqual(['10.5', null])
    expect(
      await why(account, atMarket({ side: 'sell', worstPrice: '9' })),
    ).toContain('takes no worst price')
  })

  it('at market needs somebody on the other side', async () => {
    const { net, account, placed } = start({
      worstPrice: { market: 0.05, trigger: 0.1 },
    })
    net.answer('/book', { bids: [[9.9, 1]], asks: [] })
    expect(await why(account, atMarket())).toBe('Nobody sells AUSD right now')
    expect(placed()).toEqual([])
  })
})

describe('a market order that says how far it goes and what it comes to', () => {
  const YES = market('YES', {
    id: 'YES',
    kind: 'outcome',
    price: { step: '0.01', below: '1' },
    size: { step: '0.01' },
  })
  const sent = async (
    more: object,
    book: object = {
      bids: [
        [0.48, 100],
        [0.44, 100],
        [0.4, 100],
      ],
      asks: [
        [0.5, 100],
        [0.53, 100],
        [0.7, 100],
      ],
    },
  ) => {
    const { net, account, placed } = start(
      {
        walksBook: (best) => Math.min(0.05, best / 5),
        takesMoney: ({ side }) => side === 'buy',
      },
      [YES],
    )
    net.answer('/place', { id: '77' }).answer('/book', book)
    const answer = await account.placeOrder(
      atMarket({ market: YES, size: { contracts: '10' }, ...more }),
    )
    const [order] = placed()
    return answer.state === 'refused'
      ? answer.error.message
      : [order.size, order.price, order.worth, order.gets]
  }

  it('counts what a purchase costs, level by level', async () => {
    expect(await sent({})).toEqual(['10', '0.55', '5', '10'])
    expect(await sent({ size: { contracts: '150' } })).toEqual([
      '150',
      '0.55',
      '76.5',
      '150',
    ])
  })

  it('leaves out what is too far away', async () => {
    expect(await sent({ size: { contracts: '900' } })).toEqual([
      '900',
      '0.55',
      '103',
      '200',
    ])
  })

  it('takes money for what it is', async () => {
    expect(await sent({ size: { money: '20' } })).toEqual([
      '20',
      '0.55',
      '20',
      '40',
    ])
    expect(await sent({ size: { money: '900' } })).toEqual([
      '900',
      '0.55',
      '103',
      '200',
    ])
  })

  it('says no cost of what is sold', async () => {
    expect(await sent({ side: 'sell' })).toEqual(['10', '0.43', null, null])
  })

  it('goes no further than somebody wants it to', async () => {
    const worstPrice = '0.52'
    expect(await sent({ worstPrice, size: { contracts: '150' } })).toEqual([
      '150',
      '0.52',
      '50',
      '100',
    ])
    expect(await sent({ worstPrice: '0.49' })).toBe(
      'Nobody sells YES at 0.49 or better',
    )
  })

  it('stays where a price can be', async () => {
    const book = {
      bids: [[0.01, 50]],
      asks: [
        [0.98, 5],
        [0.99, 100],
      ],
    }
    expect(await sent({}, book)).toEqual(['10', '0.99', '9.85', '10'])
    const tight = { bids: [[0.01, 50]], asks: [] }
    expect(await sent({ side: 'sell' }, tight)).toEqual([
      '10',
      '0.01',
      null,
      null,
    ])
    expect(await sent({}, tight)).toBe('Nobody sells YES right now')
  })
})

describe('an order that is not clear', () => {
  const cases: Array<[string, object, string]> = [
    ['for another account', { mode: 'paper' }, 'for a paper account'],
    ['without a mode', { mode: undefined }, 'live or paper'],
    ['without an id', { id: '' }, 'an id of its own'],
    ['with a field nobody knows', { reduce_only: true }, 'reduce_only'],
    [
      'with a size in two units',
      { size: { coins: '1', money: '1' } },
      'one unit',
    ],
    ['with a size in money', { size: { money: '10' } }, 'in money'],
    ['with a size in something else', { size: { lots: '1' } }, 'lots'],
    [
      'with a size between two steps',
      { size: { coins: '0.055' } },
      'steps of 0.01',
    ],
    ['with half a contract', { size: { contracts: '0.5' } }, 'steps of 1'],
    ['with a size of nothing', { size: { coins: '0' } }, 'above zero'],
    ['with a size that is a number', { size: { coins: 0.05 } }, 'as text'],
    ['with a price between two steps', { price: '10.15' }, '10.2 would'],
    ['without a price', { price: undefined }, 'above zero'],
    ['with a side of its own', { side: 'long' }, 'buys or sells'],
    ['at market with a price', { type: 'market' }, 'no price of its own'],
    ['of a kind nobody knows', { type: 'stop' }, 'market or a limit'],
    ['with exits that close nothing', { exits: {} }, 'Neither a stop'],
    [
      'with exits on one that closes',
      { exits: { stop: '9' }, reduceOnly: true },
      'opens',
    ],
    [
      'with a trigger and post only',
      { trigger: { kind: 'stop', price: '9' }, postOnly: true },
      'post only',
    ],
    [
      'with a trigger nobody knows',
      { trigger: { kind: 'sl', price: '9' } },
      'a stop or a target',
    ],
    [
      'on no market of this exchange',
      { market: { base: 'B', quote: 'USD' } },
      'B/USD',
    ],
  ]
  for (const [name, more, says] of cases) {
    it(`${name} goes nowhere`, async () => {
      const { account, placed } = start()
      expect(await why(account, limit(more))).toContain(says)
      expect(placed()).toEqual([])
    })
  }
})

describe('where a trigger may only close', () => {
  const stop = { trigger: { kind: 'stop', price: '9' } }

  it('one that would open goes nowhere, and says what to do', async () => {
    const { account, placed } = start({ triggersClose: true })
    expect(await why(account, limit(stop))).toContain('Make it reduce-only')
    expect(placed()).toEqual([])
  })

  it('one that closes goes out', async () => {
    const { net, account, placed } = start({ triggersClose: true })
    net.answer('/place', { id: '7' })
    expect(await why(account, limit({ ...stop, reduceOnly: true }))).toBe(
      'accepted',
    )
    expect(placed()).toHaveLength(1)
  })
})

describe('a stop and a target as one order', () => {
  const stop = { kind: 'stop', price: '9' }
  const target = { kind: 'target', price: '12' }
  const pair = (more: object = {}) =>
    atMarket({ side: 'sell', trigger: stop, otherTrigger: target, ...more })

  it('leaves with both prices, whichever is said first', async () => {
    const { net, account, placed } = start({ takesPairs: true })
    net.answer('/place', { id: '7' })
    expect(await why(account, pair())).toBe('accepted')
    expect(
      await why(account, pair({ trigger: target, otherTrigger: stop })),
    ).toBe('accepted')
    expect(
      placed().map(({ trigger, otherTrigger }) => [trigger, otherTrigger]),
    ).toEqual([
      [stop, target],
      [target, stop],
    ])
  })

  it.each([
    ['of two stops', { otherTrigger: { ...target, kind: 'stop' } }],
    ['the wrong way round', { side: 'buy' }],
    ['with one half', { trigger: undefined }],
    ['at a limit', { type: 'limit', price: '8' }],
    [
      'with a price between two steps',
      { otherTrigger: { ...target, price: '12.05' } },
    ],
  ])('goes nowhere %s', async (_, more) => {
    const { account, placed } = start({ takesPairs: true })
    expect(await why(account, pair(more))).not.toBe('accepted')
    expect(placed()).toEqual([])
  })

  it('goes nowhere at an exchange that takes only one', async () => {
    const { account, placed } = start()
    expect(await why(account, pair())).toContain('as one order')
    expect(placed()).toEqual([])
  })
})

describe('an answer that got lost', () => {
  /** The same account, without the seconds between two looks. */
  function hasty(
    order: Array<unknown>,
    place: unknown = new TypeError('gone'),
    more: Partial<AccountFile> = {},
  ) {
    const net = new FakeNet().answer('/order', ...order)
    const deps: AccountDeps = {
      name: 'Pretend',
      file: pretendAccount(more),
      key: { word: 'secret' },
      mode: 'live',
      kinds: ['spot', 'perp'],
      sign: async ({ to }) => ({ to }),
      ask: async (ask) => {
        if (ask.to === '/place') {
          if (place instanceof Error) {
            throw new ExchangeError('network', 'pretend', 'No answer')
          }
          throw new ExchangeError('unreadable', 'pretend', 'What is this')
        }
        const answer = await net.network.fetch(ask.to, {})
        return ask.read(await answer.json())
      },
      trouble: (kind, message, more) =>
        new ExchangeError(kind, 'pretend', message, more),
      refusal: () => null,
      named: async () => [A],
      find: async () => A,
      book: async () => ({ bids: [], asks: [], ts: 0 }),
      pool: () => {
        throw new Error('Nobody listens')
      },
      onClose: () => {},
      lookAfterMs: [1, 1, 1],
    }
    return { net, account: createAccount(deps) }
  }
  const there = {
    order: {
      id: '77',
      marketId: 'AUSD',
      side: 'buy',
      type: 'limit',
      size: '5',
    },
  }

  it('is found by our own id', async () => {
    const { net, account } = hasty([{ order: null }, there])
    const answer = await account.placeOrder(limit())
    expect(answer).toMatchObject({ state: 'accepted', id: '77', filled: '0' })
    expect(net.asked).toEqual(['/order?AUSD&own-1', '/order?AUSD&own-1'])
  })

  it('may have been a no', async () => {
    const { account } = hasty([
      { order: { ...there.order, state: 'refused', why: 'noMargin' } },
    ])
    const answer = await account.placeOrder(limit())
    expect(answer).toMatchObject({
      state: 'refused',
      error: { said: 'noMargin' },
    })
  })

  it('means that it never arrived when the exchange does not have it', async () => {
    const { net, account } = hasty([{ order: null }])
    expect(await account.placeOrder(limit())).toMatchObject({
      state: 'refused',
      error: { kind: 'network' },
    })
    expect(net.asked).toHaveLength(3)
  })

  it('stays unknown where one that ended may be forgotten', async () => {
    const { account } = hasty([{ order: null }], undefined, { forgets: true })
    expect(await account.placeOrder(limit())).toMatchObject({
      state: 'unknown',
    })
  })

  it('never arrived where one is only forgotten after a while', async () => {
    const { account } = hasty([{ order: null }], undefined, {
      forgets: 'later',
    })
    expect(await account.placeOrder(limit())).toMatchObject({
      state: 'refused',
    })
  })

  it('stays unknown where orders are told a while later (Kalshi)', async () => {
    const { account } = hasty([{ order: null }], undefined, { tellsLate: true })
    expect(await account.placeOrder(limit())).toMatchObject({
      state: 'unknown',
    })
  })

  it('is looked for by its number where that follows from the order', async () => {
    const { net, account } = hasty([there], undefined, {
      numberOf: ({ id, at }, { word }) => `${word}-${id}-${at > 0}`,
    })
    expect(await account.placeOrder(limit())).toMatchObject({
      state: 'accepted',
      id: '77',
    })
    expect(net.asked).toEqual(['/order?AUSD&secret-own-1-true'])
  })

  it('stays unknown while nobody can say', async () => {
    const { account } = hasty([
      { order: null },
      () => {
        throw new TypeError('x')
      },
    ])
    expect(await account.placeOrder(limit())).toMatchObject({
      state: 'unknown',
    })
  })

  it('is looked for too when it cannot be read', async () => {
    const { account } = hasty([there], {})
    const answer = await account.placeOrder(limit())
    expect(answer).toMatchObject({ state: 'accepted', id: '77' })
  })
})

describe('a cancel', () => {
  it('says what became of it', async () => {
    const { net, account } = start()
    net.answer('/cancel', {})
    expect(await account.cancelOrder(A, '77')).toEqual({ state: 'cancelled' })
    net.answer('/cancel', new Response('Order not found', { status: 400 }))
    expect(await account.cancelOrder(A, '77')).toMatchObject({
      state: 'refused',
      error: { said: 'Order not found' },
    })
  })

  it('whose answer got lost looks at the order', async () => {
    const { net, account } = start()
    const lost = () => {
      throw new TypeError('gone')
    }
    const order = { id: '77', marketId: 'AUSD', side: 'buy', type: 'limit' }
    net
      .answer('/cancel', lost)
      .answer('/order', { order: { ...order, state: 'cancelled' } })
    expect((await account.cancelOrder(A, '77')).state).toBe('cancelled')
    net.answer('/order', { order: { ...order, state: 'open' } })
    expect((await account.cancelOrder(A, '77')).state).toBe('refused')
    net.answer('/order', lost)
    expect((await account.cancelOrder(A, '77')).state).toBe('unknown')
  })
})

describe('an order that some accounts read as another', () => {
  const careful = (more: Partial<AccountFile> = {}) =>
    start({
      checkFirst: ({ type }) => type === 'market',
      checkKey: () => ({ to: '/key', read: ({ wrong }) => wrong ?? null }),
      ...more,
    })
  const askedKey = (net: FakeNet) =>
    net.asked.filter((url) => url.endsWith('/key')).length

  it('leaves once the key has been asked about, and that once', async () => {
    const { net, account, placed } = careful()
    net.answer('/key', {}).answer('/place', { id: '7' })
    expect(await why(account, limit())).toBe('accepted')
    expect(askedKey(net)).toBe(0)
    expect(await why(account, atMarket())).toBe('accepted')
    expect(await why(account, atMarket())).toBe('accepted')
    expect(askedKey(net)).toBe(1)
    expect(placed()).toHaveLength(3)
  })

  it('goes nowhere on such an account, or when nobody says', async () => {
    const { net, account, placed } = careful()
    const failed = await account.placeOrder(atMarket())
    expect(failed).toMatchObject({
      state: 'refused',
      error: { kind: 'network' },
    })
    net.answer('/key', { wrong: 'This is an old account' })
    expect(await why(account, atMarket())).toBe('This is an old account')
    expect(placed()).toEqual([])
    // It may have become another one since.
    net.answer('/key', {}).answer('/place', { id: '7' })
    expect(await why(account, atMarket())).toBe('accepted')
  })
})

describe('a key', () => {
  it('has to be whole before anything is asked with it', () => {
    const { exchange, net } = start({
      keyTrouble: ({ word }) => (word === 'bad' ? 'Not that word' : null),
    })
    expect(() => exchange.connect({ key: {} })).toThrow('needs its word')
    expect(() => exchange.connect({ key: { word: 'bad' } })).toThrow(
      'Not that word',
    )
    expect(net.asked).toEqual([])
  })

  it('is in no error', async () => {
    const { account } = start({
      sign: (_, { word }) => {
        throw new Error(`Cannot sign with ${word}`)
      },
    })
    const answer = await account.placeOrder(limit())
    expect(answer).toMatchObject({ state: 'refused', error: { kind: 'key' } })
    const error = answer.state === 'refused' ? answer.error : null
    expect(`${error?.stack} ${error?.cause}`).not.toContain('secret')
  })
})

describe('leverage', () => {
  const file = (now: object): Partial<AccountFile> => ({
    leverage: () => ({ to: '/leverage', read: () => now as never }),
    setLeverage: (_, to) => [
      {
        to: '/set',
        method: 'POST',
        body: JSON.stringify(to),
        signed: true,
        read: () => {},
      },
    ],
  })
  const perp = market('A', { kind: 'perp', maxLeverage: 20 })

  it('is set only when it is another, and keeps cross or isolated', async () => {
    const { net, account } = start(file({ times: 5, isolated: true }), [perp])
    net.answer('/leverage', {}).answer('/set', {})
    await account.setLeverage(perp, 5)
    expect(net.asked).not.toContain('https://pretend.test/set')
    expect(await account.setLeverage(perp, 10)).toEqual({
      times: 10,
      isolated: true,
    })
    expect(net.sent.at(-1)?.body).toBe('{"times":10,"isolated":true}')
  })

  it('is a whole number the market allows', async () => {
    const { account } = start(file({ times: 5, isolated: true }), [perp])
    for (const times of [0, 2.5, 21, NaN]) {
      await expect(account.setLeverage(perp, times)).rejects.toThrow(
        'from 1 to 20',
      )
    }
  })
})

describe('leverage on an order', () => {
  const perp = market('A', {
    kind: 'perp',
    settle: 'USD',
    contractSize: 0.01,
    size: { step: '1' },
    maxLeverage: 20,
  })
  const step = (body: unknown) => ({
    to: '/set',
    method: 'POST' as const,
    body: JSON.stringify(body),
    signed: true as const,
    read: () => {},
  })
  const file = (more: Partial<AccountFile> = {}): Partial<AccountFile> => ({
    leverage: () => ({ to: '/leverage', read: (now) => now as never }),
    setLeverage: (_, to) => [step(to)],
    ...more,
  })
  const begin = (more: Partial<AccountFile> = {}, isolated = false) => {
    const all = start(file(more), [perp])
    all.net
      .answer('/leverage', { times: 5, isolated })
      .answer('/set', {})
      .answer('/place', { id: '7' })
    return all
  }
  const paths = (net: FakeNet) =>
    net.sent.map(({ url }) => url.replace('https://pretend.test', ''))

  it('is set before it leaves, and only when it is another', async () => {
    const { net, account, placed } = begin()
    expect(await why(account, limit({ leverage: 10 }))).toBe('accepted')
    expect(paths(net)).toEqual(['/leverage', '/set', '/place'])
    expect(placed()[0].leverage).toEqual({ times: 10, isolated: false })
    await account.placeOrder(limit({ leverage: 5 }))
    expect(paths(net).slice(3)).toEqual(['/leverage', '/place'])
  })

  it('keeps the order here when it cannot be set', async () => {
    const { net, account, placed } = begin()
    net.answer('/set', () => {
      throw new TypeError('no route')
    })
    expect(await why(account, limit({ leverage: 10 }))).toContain('reached')
    expect(await why(account, limit({ leverage: 50, market: perp }))).toContain(
      'from 1 to 20',
    )
    expect(placed()).toEqual([])
  })

  it('changes nothing for an order that cannot leave', async () => {
    const { net, account } = begin()
    const odd = limit({ leverage: 10, price: '10.15' })
    expect(await why(account, odd)).toContain('10.2 would')
    expect(paths(net)).toEqual([])
  })

  it('is nothing for coins', async () => {
    const { account } = start(file(), [market('A')])
    const order = limit({ leverage: 2, market: { base: 'A', quote: 'USD' } })
    expect(await why(account, order)).toContain('spot has none')
  })

  it('is asked for where every order has to say it', async () => {
    const { net, account, placed } = begin({ leverageOnOrder: true })
    await account.placeOrder(limit())
    expect(paths(net)).toEqual(['/leverage', '/place'])
    expect(placed()[0].leverage).toEqual({ times: 5, isolated: false })
  })

  it('goes on the order alone where there is nothing to set', async () => {
    const { net, account, placed } = begin(
      { leverageOnOrder: true, setLeverage: () => [] },
      true,
    )
    await account.placeOrder(limit({ leverage: 10 }))
    expect(paths(net)).not.toContain('/set')
    expect(placed()[0].leverage).toEqual({ times: 10, isolated: true })
    await expect(account.setLeverage(perp, 10)).rejects.toThrow(
      'from the order that opens it',
    )
  })
})

describe('leverage where isolated is a setting of the account', () => {
  const perp = market('A', { kind: 'perp', maxLeverage: 20 })
  const asks = [
    { to: '/account', read: (answer: any) => answer.isolated },
    { to: '/times', read: (answer: any) => answer.times },
  ]

  it('is put together from several answers, and changes only itself', async () => {
    const { net, account } = start(
      {
        isolatesAll: true,
        leverage: () => ({
          asks,
          read: ([isolated, times]) => ({ isolated, times }),
        }),
        setLeverage: (_, to) => [
          {
            to: '/set',
            method: 'POST',
            body: JSON.stringify(to),
            signed: true,
            read: () => {},
          },
        ],
      },
      [perp],
    )
    net
      .answer('/account', { isolated: false })
      .answer('/times', { times: 5 })
      .answer('/set', {})
    await expect(
      account.setLeverage(perp, 10, { isolated: true }),
    ).rejects.toThrow('a setting of the whole account')
    expect(net.asked).not.toContain('https://pretend.test/set')
    expect(await account.setLeverage(perp, 10)).toEqual({
      times: 10,
      isolated: false,
    })
  })
})

describe('an answer that says what to ask next', () => {
  it('is followed, and read together with what came of it', async () => {
    const list = (of: string) => ({
      to: `/open?${of}`,
      read: (all: any) => all,
    })
    const { net, account } = start({
      openOrders: () => ({
        asks: [{ to: '/where', read: (names) => names }, list('stops')],
        more: ([names]) => names.map(list),
        read: ([, ...all]: Array<Array<any>>) => all.flat(),
      }),
    })
    const one = (id: string, updatedAt: number) => ({
      id,
      marketId: 'AUSD',
      side: 'buy',
      type: 'limit',
      size: '5',
      state: 'open',
      updatedAt,
    })
    net
      .answer('/where', ['x', 'y'])
      .answer('/open?stops', [one('1', 3)])
      .answer('/open?x', [one('2', 2)])
      .answer('/open?y', [one('3', 1)])
    const all = await account.openOrders()
    expect(all.map(({ id }) => id)).toEqual(['1', '2', '3'])
  })
})

describe('an order that went on under a number nobody said', () => {
  const stop = {
    id: '1',
    ownId: 'own-1',
    marketId: 'AUSD',
    side: 'sell',
    type: 'market',
    size: '5',
    trigger: { kind: 'stop', price: '9' },
    why: 'Its trigger went off',
    updatedAt: 1,
  }
  const after = {
    ...stop,
    id: '9',
    trigger: null,
    why: null,
    state: 'filled',
    filled: '5',
    averagePrice: '8.9',
    updatedAt: 2,
  }
  const became: AccountFile['became'] = ({ ownId }) => [
    { to: `/after?${ownId}`, read: (answer: any) => answer.order },
  ]

  it('is found by asking, and stays the one it was', async () => {
    const { net, account } = start({ became })
    net.answer('/order?', { order: stop }).answer('/after?', { order: after })
    expect(await account.order(A, { id: '1' })).toMatchObject({
      id: '1',
      ownId: 'own-1',
      trigger: { kind: 'stop', price: '9' },
      state: 'filled',
      averagePrice: '8.9',
    })
  })

  it('is looked up when its number is all they say (Bitget)', async () => {
    const { net, account } = start({ became })
    const now = { id: '9', marketId: 'AUSD', side: 'sell' }
    net
      .answer('/order?AUSD&1', { order: stop })
      .answer('/after?', { order: now })
      .answer('/order?AUSD&9', { order: null }, { order: after })
    // Younger than their list of orders.
    expect(await account.order(A, { id: '1' })).toMatchObject({
      id: '1',
      state: 'open',
    })
    expect(await account.order(A, { id: '1' })).toMatchObject({
      id: '1',
      trigger: { kind: 'stop', price: '9' },
      state: 'filled',
      averagePrice: '8.9',
    })
  })

  it('may take several answers to be told (Bitget)', async () => {
    const { net, account } = start({
      order: () => [
        {
          asks: [{ to: '/waiting', read: (answer: any) => answer }],
          more: () => [{ to: '/price', read: (answer: any) => answer }],
          read: ([order, price]: any) => ({
            ...order,
            state: 'open',
            trigger: { kind: price > 9 ? 'stop' : 'target', price: '9' },
          }),
        },
      ],
    })
    net.answer('/waiting', stop).answer('/price', 10)
    expect(await account.order(A, { id: '1' })).toMatchObject({
      state: 'open',
      trigger: { kind: 'stop' },
    })
  })

  it('is over when nothing came of it', async () => {
    const { net, account } = start({ became })
    net.answer('/order?', { order: stop }).answer('/after?', { order: null })
    expect(await account.order(A, { id: '1' })).toMatchObject({
      state: 'cancelled',
      why: 'Its trigger went off',
    })
  })

  it('is cancelled under the number it has now', async () => {
    const { net, account } = start({
      became,
      cancel: (_, id) => [
        {
          to: `/cancel?${id}`,
          method: 'POST',
          signed: true,
          // Null is a place that does not know it.
          read: ({ ok }: any) => (ok ? undefined : null) as never,
        },
      ],
    })
    net
      .answer('/order?', { order: stop })
      .answer('/after?', { order: { ...after, state: 'open', filled: '0' } })
      .answer('/cancel?1', { ok: false })
      .answer('/cancel?9', { ok: true })
    expect(await account.cancelOrder(A, '1')).toEqual({ state: 'cancelled' })
  })
})

describe('listening to an account', () => {
  const order = {
    id: '77',
    marketId: 'AUSD',
    side: 'buy',
    type: 'limit',
    size: '5',
    state: 'open',
  }
  function listen() {
    const all = start()
    const heard: Array<AccountOrder> = []
    const states: Array<string> = []
    const stop = all.account.watchOrders(
      (each) => heard.push(each),
      ({ is }) => states.push(is),
    )
    const joined = () =>
      all.net.socket.says(
        { on: 'orders', joined: true },
        { on: 'list', joined: true },
      )
    return { ...all, heard, states, stop, joined }
  }

  it('is live once the exchange has said yes to everything', async () => {
    const { net, states, joined, heard } = listen()
    await until(() => net.sockets.length > 0 && net.socket.sent.length > 0)
    expect(net.socket.asked).toEqual(['+orders', '+list'])
    net.socket.says({ on: 'orders', joined: true })
    expect(states).toEqual(['starting'])
    joined()
    expect(states).toEqual(['starting', 'live'])
    net.socket.says({ on: 'orders', orders: [order] })
    expect(heard).toHaveLength(1)
    expect(heard[0]).toMatchObject({ size: '0.05', market: { id: 'AUSD' } })
  })

  it('asks for the list where the exchange does not send one', async () => {
    const all = start({ streamsOpenOrders: undefined })
    all.net.answer('/open', [order])
    const heard: Array<AccountOrder> = []
    all.account.watchOrders((each) => heard.push(each))
    const { net } = all
    await until(() => net.sockets.length > 0 && net.socket.sent.length > 0)
    // Before that a change could fall between the list and the stream.
    expect(net.asked.some((url) => url.includes('/open'))).toBe(false)
    net.socket.says(
      { on: 'orders', joined: true },
      { on: 'list', joined: true },
    )
    await until(() => net.asked.some((url) => url.includes('/open')))
    await wait(5)
    // What was open before is no news.
    expect(heard).toEqual([])

    // After a cut it asks again, and one that is gone from the list is over.
    all.net
      .answer('/open', [])
      .answer('/order', { order: { ...order, state: 'filled' } })
    net.socket.drops()
    await until(() => net.sockets.length > 1 && net.socket.sent.length > 0)
    net.socket.says(
      { on: 'orders', joined: true },
      { on: 'list', joined: true },
    )
    await until(() => heard.length > 0)
    expect(heard.map(({ id, state }) => [id, state])).toEqual([
      ['77', 'filled'],
    ])
  })

  it('says since when it has heard nothing', async () => {
    const { net, account, joined } = listen()
    const since: Array<number> = []
    account.watchOrders(
      () => {},
      (state) => {
        if (state.is === 'waiting') since.push(state.since)
      },
    )
    await until(() => net.sockets.length > 0 && net.socket.sent.length > 0)
    joined()
    const last = Date.now()
    await wait(30)
    net.socket.drops()
    await until(() => since.length > 0)
    expect(since).toHaveLength(1)
    expect(Math.abs(since[0] - last)).toBeLessThan(25)
  })

  it('has a connection of its own, and two accounts have two', async () => {
    const { net, exchange, joined } = listen()
    await until(() => net.sockets.length > 0 && net.socket.sent.length > 0)
    joined()
    exchange.watchTrades(A, () => {})
    exchange.connect({ key: { word: 'other' } }).watchOrders(() => {})
    await until(() => net.sockets.length === 3)
    expect(net.sockets).toHaveLength(3)
  })

  it('stops with the last one who listens', async () => {
    const { net, account, stop } = listen()
    const stopOther = account.watchBalances(() => {})
    await until(() => net.sockets.length > 0 && net.socket.sent.length > 0)
    stop()
    await wait(20)
    expect(net.socket.asked).toEqual(['+orders', '+list'])
    stopOther()
    await until(() => net.socket.sent.length > 1)
    expect(net.socket.asked.slice(2)).toEqual(['-orders', '-list'])
  })

  it('asks for the money when it begins and after something happened', async () => {
    const { net, account, joined } = listen()
    const money = [{ currency: 'USD', total: '10', available: '9' }]
    net.answer('/money', money)
    const heard: Array<Array<Balance>> = []
    account.watchBalances((all) => heard.push(all))
    await until(() => heard.length > 0)
    expect(heard[0]).toEqual(money)
    joined()
    net.socket.says({ on: 'orders', orders: [order] })
    await until(() => heard.length > 1)
    expect(heard).toHaveLength(2)
  })

  it('ends when the exchange will not send it', async () => {
    const { net, states } = listen()
    await until(() => net.sockets.length > 0 && net.socket.sent.length > 0)
    net.socket.says({ on: 'orders', refused: 'Bad key' })
    expect(states.at(-1)).toBe('refused')
  })
})

describe('an account that has to be asked (Upbit)', () => {
  const row = (id: string, more: object = {}) => ({
    id,
    marketId: 'AUSD',
    side: 'buy',
    type: 'limit',
    size: '5',
    filled: '0',
    state: 'open',
    ...more,
  })

  function listen(open: Array<unknown>, everyMs = 40) {
    const all = start({
      streamsOpenOrders: undefined,
      watch: () => [],
      asksEveryMs: everyMs,
    })
    all.net.answer('/open', ...open)
    const heard: Array<AccountOrder> = []
    const states: Array<string> = []
    const stop = all.account.watchOrders(
      (each) => heard.push(each),
      ({ is }) => states.push(is),
    )
    const times = (what: string) =>
      all.net.asked.filter((url) => url.includes(what)).length
    return { ...all, heard, states, stop, times }
  }

  it('hears of what is new, what has filled and what is over', async () => {
    const { net, heard, states, stop, times } = listen([
      [row('1')],
      [row('1', { filled: '2' }), row('2')],
      [row('2')],
    ])
    net.answer('/order?AUSD&1', {
      order: row('1', { filled: '5', state: 'filled' }),
    })
    await until(() => heard.length === 3)
    expect(heard.map(({ id, state, filled }) => [id, state, filled])).toEqual([
      ['1', 'open', '0.02'],
      ['2', 'open', '0'],
      ['1', 'filled', '0.05'],
    ])
    expect(states).toEqual(['starting', 'live'])
    expect(net.sockets).toEqual([])
    stop()
    const asked = times('/open')
    await wait(100)
    expect(times('/open')).toBe(asked)
  })

  it('looks at once after an order of ours, and after a cancel', async () => {
    const { net, account, heard, times } = listen([[]], 60_000)
    net
      .answer('/place', { id: '77' })
      .answer('/cancel', {})
      .answer('/order?AUSD&77', {
        order: row('77', { filled: '5', state: 'filled' }),
      })
    await until(() => times('/open') === 1)
    await wait(5)
    expect(await account.placeOrder(limit())).toMatchObject({ id: '77' })
    await until(() => heard.some(({ state }) => state === 'filled'))
    // It was over before anybody could see it in the list.
    expect(heard.at(-1)).toMatchObject({ id: '77', state: 'filled' })
    expect(times('/open')).toBe(2)
    await account.cancelOrder(A, '78')
    await until(() => times('/open') === 3)
    expect(times('/open')).toBe(3)
  })

  it('asks for the money when something happened', async () => {
    const { net, account, times } = listen([[], [row('1')]])
    net.answer('/money', [{ currency: 'USD', total: '10', available: '9' }])
    account.watchBalances(() => {})
    await until(() => times('/money') === 2)
    expect(times('/money')).toBe(2)
  })

  it('says when nobody answers, and asks less often until one does', async () => {
    const down = () => {
      throw new TypeError('gone')
    }
    const { states, times } = listen([[], down, down, []], 30)
    await until(() => states.length > 4)
    expect(states).toEqual(['starting', 'live', 'waiting', 'waiting', 'live'])
    expect(times('/open')).toBe(4)
  })

  it('ends when the key is refused', async () => {
    const no = new Response('{}', { status: 401 })
    const { states, times } = listen([no])
    await until(() => states.includes('refused'))
    await wait(100)
    expect(states).toEqual(['starting', 'refused'])
    expect(times('/open')).toBe(1)
  })
})

describe('asking for orders', () => {
  const row = (id: string, more: object = {}) => ({
    id,
    marketId: 'AUSD',
    side: 'buy',
    type: 'limit',
    size: '5',
    filled: '0',
    state: 'open',
    ...more,
  })

  it('puts the rows of one order together', async () => {
    const { net, account } = start({
      fills: () => ({ to: '/fills', read: (answer) => answer }),
    })
    const stop = { kind: 'stop', price: '9' }
    const of = { marketId: 'AUSD', orderId: '1', fee: null }
    net
      .answer('/past', [
        row('1', { state: 'filled', filled: '5', trigger: null, updatedAt: 3 }),
        row('1', { trigger: stop, updatedAt: 1 }),
        row('2', { updatedAt: 2 }),
        row('3', { marketId: 'gone', state: 'filled', updatedAt: 4 }),
      ])
      .answer('/fills', [
        { ...of, id: 'a', size: '2', price: '9' },
        { ...of, id: 'b', size: '3', price: '8' },
      ])
    const past = await account.pastOrders()
    expect(past).toHaveLength(1)
    expect(past[0]).toMatchObject({
      id: '1',
      filled: '0.05',
      averagePrice: '8.4',
      trigger: stop,
    })
  })

  it('throws when nobody answers, because none is an answer', async () => {
    const { net, account } = start()
    net.answer('/open', new Response('', { status: 500 }))
    await expect(account.openOrders()).rejects.toThrow('trouble of its own')
    net.answer('/open', [])
    expect(await account.openOrders()).toEqual([])
  })
})
