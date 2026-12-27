// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What happened to an order while nobody heard it is found out all the same. */
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
  setSystemTime,
  spyOn,
} from 'bun:test'

import { followAccount } from '../account-orders'
import type {
  Account,
  AccountNews,
  FollowedAccount,
  KnownOrder,
} from '../account-orders'
import type {
  NormalizedOrderUpdate,
  OrderFeedState,
} from '@pairlens/market-engine/types'

const START = 1_800_000_000_000
const SECOND = 1000
const MINUTE = 60 * SECOND

function order(
  orderId: string,
  over: Partial<NormalizedOrderUpdate> = {},
): NormalizedOrderUpdate {
  return {
    orderId,
    pair: 'BTC-USDT',
    side: 'sell',
    type: 'limit',
    size: '1',
    price: '90',
    fillSize: '0',
    avgPrice: '0',
    status: 'live',
    fee: '0',
    feeCcy: '',
    ts: START - MINUTE,
    createdAt: START - MINUTE,
    ...over,
  }
}

const sold = (orderId: string, over: Partial<NormalizedOrderUpdate> = {}) =>
  order(orderId, { status: 'filled', fillSize: '1', avgPrice: '90', ...over })

/** An exchange with one account of ours, and what the terminal makes of it. */
function exchange(over: Partial<Account> = {}) {
  const known = new Map<string, NormalizedOrderUpdate>()
  const at = {
    open: [] as Array<NormalizedOrderUpdate>,
    history: [] as Array<NormalizedOrderUpdate>,
    answers: true,
    asked: [] as Array<Array<string> | undefined>,
    counted: [] as Array<[string, number]>,
    told: [] as Array<AccountNews>,
    caughtUp: 0,
    listening: false,
    say: (_data: unknown) => {},
    feed: (state: OrderFeedState['state'], since = Date.now()) =>
      at.say({ type: 'feed', state, since }),
    status: (id: string) => known.get(id)?.status,
  }
  const account: Account = {
    connect: async () => {},
    listen: (hear) => {
      at.listening = true
      at.say = hear
      return () => (at.listening = false)
    },
    list: async (pairs) => {
      at.asked.push(pairs)
      if (!at.answers) throw new Error('timed out')
      return { open: [...at.open], history: [...at.history] }
    },
    known: () => [...known.values()] as Array<KnownOrder>,
    show: (o) => known.set(o.orderId, o),
    count: (o, when) => at.counted.push([o.orderId, when]),
    onCaughtUp: () => (at.caughtUp += 1),
    tell: (news) => at.told.push(news),
    ...over,
  }
  return { at, account }
}

let following: FollowedAccount | null = null
const follow = async (account: Account) => {
  following = followAccount(account)
  await pass(0)
  return following
}

/** Time goes by, and everything that answers in it has answered. */
async function pass(ms: number): Promise<void> {
  const until = Date.now() + ms
  for (;;) {
    for (let i = 0; i < 20; i++) await Promise.resolve()
    const left = until - Date.now()
    if (left <= 0) return
    jest.advanceTimersByTime(Math.min(left, SECOND))
  }
}

const warn = spyOn(console, 'warn')

beforeEach(() => {
  jest.useFakeTimers()
  setSystemTime(START)
  warn.mockImplementation(() => {})
})
afterEach(() => {
  following?.stop()
  following = null
  jest.useRealTimers()
  setSystemTime()
  warn.mockReset()
})

describe('an exchange that sends every update', () => {
  it('is asked once, and what it sends is shown and counted', async () => {
    const { at, account } = exchange()
    at.open = [order('stop')]
    at.history = [sold('last week', { ts: START - 7 * 24 * 60 * MINUTE })]
    await follow(account)
    expect(at.asked).toEqual([undefined])
    // Losses of other days were counted then.
    expect(at.counted).toEqual([])

    at.say(sold('stop', { ts: START + 5 }))
    expect(at.status('stop')).toBe('filled')
    expect(at.counted).toEqual([['stop', START + 5]])

    await pass(60 * MINUTE)
    expect(at.asked).toHaveLength(1)
    expect(at.told).toEqual([])
  })
})

describe('an exchange that refuses the feed', () => {
  it('is told about, and the orders are asked for instead', async () => {
    const { at, account } = exchange()
    at.open = [order('stop')]
    await follow(account)
    at.feed('down')
    await pass(10 * SECOND)
    expect(at.told).toEqual([])

    // The stop loss goes off, and nobody says so.
    at.open = []
    at.history = [sold('stop', { ts: START + 5 * SECOND })]
    await pass(15 * SECOND)
    expect(at.told).toEqual(['unheard'])
    expect(at.status('stop')).toBe('filled')
    expect(at.counted).toEqual([['stop', START + 5 * SECOND]])
    expect(at.caughtUp).toBe(1)

    // It goes on, and says it once.
    const asked = at.asked.length
    await pass(5 * MINUTE)
    expect(at.asked.length).toBe(asked + 10)
    expect(at.told).toEqual(['unheard'])
    expect(at.counted).toHaveLength(1)

    at.feed('up', START)
    await pass(SECOND)
    expect(at.told).toEqual(['unheard', 'fine'])
    await pass(60 * MINUTE)
    expect(at.asked.length).toBe(asked + 11)
    expect(at.counted).toHaveLength(1)
  })

  it('finds a new order right after it was placed', async () => {
    const { at, account } = exchange()
    const { look } = await follow(account)
    at.feed('down')
    at.open = [order('new', { ts: START + SECOND })]
    look()
    await pass(2 * SECOND)
    expect(at.status('new')).toBe('live')
  })
})

describe('a feed that was away for a moment', () => {
  it('is caught up with, without a word', async () => {
    const { at, account } = exchange()
    at.open = [order('stop')]
    await follow(account)
    await pass(60 * MINUTE)

    // The laptop was closed for an hour. The exchange dates the order by the
    // day it was placed.
    at.open = []
    at.history = [sold('stop'), sold('yesterday', { ts: START - 60 * MINUTE })]
    at.feed('up', START + 10 * MINUTE)
    await pass(SECOND)
    expect(at.status('stop')).toBe('filled')
    expect(at.counted).toEqual([['stop', Date.now()]])
    expect(at.told).toEqual([])
  })

  it('believes the feed over a list that was asked for before it', async () => {
    const { at, account } = exchange()
    at.open = [order('stop')]
    await follow(account)
    let answer = (_: unknown) => {}
    account.list = () => new Promise((resolve) => (answer = resolve))
    at.feed('up', START)
    await pass(SECOND)
    at.say(sold('stop', { ts: START + SECOND }))
    answer({ open: [order('stop')], history: [] })
    await pass(SECOND)
    expect(at.status('stop')).toBe('filled')
    expect(at.counted).toHaveLength(1)
  })

  it('names the market of an order that is not on the lists', async () => {
    const { at, account } = exchange()
    at.open = [order('stop'), order('bid', { pair: 'ETH-USDT' })]
    await follow(account)
    at.open = [order('bid', { pair: 'ETH-USDT' })]
    account.list = async (pairs) => {
      at.asked.push(pairs)
      const named = pairs?.includes('BTC-USDT')
      return { open: at.open, history: named ? [sold('stop')] : [] }
    }
    at.feed('up', START)
    await pass(SECOND)
    expect(at.asked).toEqual([undefined, [], ['BTC-USDT']])
    expect(at.status('stop')).toBe('filled')
  })

  it('counts what was bought before what was sold', async () => {
    const { at, account } = exchange()
    await follow(account)
    at.history = [
      sold('second', { ts: START + 2 }),
      sold('first', { side: 'buy', ts: START + 1 }),
    ]
    at.feed('up', START)
    await pass(SECOND)
    expect(at.counted.map(([id]) => id)).toEqual(['first', 'second'])
  })

  it('looks again for an order that is on neither list yet', async () => {
    const { at, account } = exchange()
    at.open = [order('stop')]
    await follow(account)
    at.open = []
    at.feed('up', START)
    await pass(SECOND)
    expect(at.status('stop')).toBe('live')
    at.history = [sold('stop')]
    await pass(30 * SECOND)
    expect(at.status('stop')).toBe('filled')
    expect(at.counted).toHaveLength(1)
  })

  it('gives an order that never turns up a rest', async () => {
    const { at, account } = exchange()
    at.open = [order('stop')]
    await follow(account)
    at.open = []
    at.feed('up', START)
    await pass(60 * MINUTE)
    // The start, and four looks of two questions each.
    expect(at.asked).toHaveLength(9)
  })
})

describe('an account that does not answer', () => {
  it('is told about and asked again until it does', async () => {
    const { at, account } = exchange()
    at.answers = false
    await follow(account)
    expect(at.told).toEqual(['unread'])
    at.open = [order('stop')]
    at.answers = true
    await pass(6 * SECOND)
    expect(at.told).toEqual(['unread', 'fine'])
    expect(at.status('stop')).toBe('live')
    expect(at.caughtUp).toBe(1)
  })

  it('is asked less and less often', async () => {
    const { at, account } = exchange()
    at.answers = false
    await follow(account)
    await pass(60 * MINUTE)
    expect(at.asked.length).toBeGreaterThan(10)
    expect(at.asked.length).toBeLessThan(20)
    expect(at.told).toEqual(['unread'])
  })

  it('gets a moment before anybody hears of it, once it has answered', async () => {
    const { at, account } = exchange()
    await follow(account)
    at.answers = false
    at.feed('up', START)
    await pass(16 * SECOND)
    expect(at.told).toEqual([])
    await pass(MINUTE)
    expect(at.told).toEqual(['unread'])
  })

  it('is no news where most people never opened one', async () => {
    const { at, account } = exchange({ mayBeClosed: true })
    at.answers = false
    await follow(account)
    at.feed('down')
    await pass(10 * MINUTE)
    expect(at.told).toEqual([])
    // It is open after all, and still refuses the feed.
    at.answers = true
    await pass(10 * MINUTE)
    expect(at.told).toEqual(['unheard'])
  })

  it('is left alone when the exchange does not serve this country', async () => {
    const { at, account } = exchange()
    account.list = async (pairs) => {
      at.asked.push(pairs)
      throw Object.assign(new Error('no'), { name: 'GeoRestrictedError' })
    }
    await follow(account)
    await pass(60 * MINUTE)
    expect(at.asked).toHaveLength(1)
    expect(at.told).toEqual(['unread'])
  })

  it('connects again when its connector could not start', async () => {
    let tries = 0
    const { at, account } = exchange({
      connect: async () => {
        if (++tries < 3) throw new Error('not yet')
      },
    })
    at.open = [order('stop')]
    await follow(account)
    expect(at.listening).toBe(false)
    await pass(MINUTE)
    expect(tries).toBe(3)
    expect(at.listening).toBe(true)
    expect(at.status('stop')).toBe('live')
  })
})

describe('a venue without a feed', () => {
  it('is asked while an order of ours waits there, and not longer', async () => {
    const { at, account } = exchange()
    account.listen = (hear) => {
      hear({ type: 'feed', state: 'none', since: Date.now() })
      return () => {}
    }
    const { look } = await follow(account)
    await pass(60 * MINUTE)
    expect(at.asked).toHaveLength(1)

    at.open = [order('bid', { ts: Date.now() })]
    look()
    await pass(2 * SECOND)
    expect(at.status('bid')).toBe('live')

    await pass(MINUTE)
    at.open = []
    at.history = [sold('bid', { ts: Date.now() })]
    await pass(MINUTE)
    expect(at.status('bid')).toBe('filled')
    expect(at.counted).toHaveLength(1)
    expect(at.told).toEqual([])

    const asked = at.asked.length
    await pass(60 * MINUTE)
    expect(at.asked).toHaveLength(asked)
  })

  it('that keeps no orders is not asked again', async () => {
    const { at, account } = exchange({ listen: undefined })
    account.list = async (pairs) => {
      at.asked.push(pairs)
      return { success: false, error: 'unsupported' }
    }
    await follow(account)
    await pass(60 * MINUTE)
    expect(at.asked).toHaveLength(1)
    expect(at.told).toEqual([])
  })
})

describe('an account that is taken away', () => {
  it('takes its feed, its questions and its message with it', async () => {
    const { at, account } = exchange()
    const { stop } = await follow(account)
    at.feed('down')
    await pass(MINUTE)
    stop()
    const asked = at.asked.length
    expect(at.listening).toBe(false)
    expect(at.told).toEqual(['unheard', 'gone'])
    await pass(60 * MINUTE)
    expect(at.asked).toHaveLength(asked)
  })

  it('while it is still connecting never opens the feed', async () => {
    let connected = () => {}
    const { at, account } = exchange({
      connect: () => new Promise<void>((resolve) => (connected = resolve)),
    })
    const { stop } = await follow(account)
    stop()
    connected()
    await pass(MINUTE)
    expect(at.listening).toBe(false)
    expect(at.asked).toEqual([])
  })
})
