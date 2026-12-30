// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/** Requests: the budget, the no in each of its forms, and what it lists. */
import { describe, expect, it } from 'bun:test'
import { createExchange } from '../core/exchange'
import { isExchangeError } from '../errors'
import { FakeNet, keptList, market, pretend, until, wait } from './pretend'
import type { ExchangeOptions, KeptMarkets } from '../core/exchange'
import type { ExchangeFile } from '../format'

function start(
  more: Partial<ExchangeFile> = {},
  options: ExchangeOptions = {},
) {
  const net = new FakeNet().answer('/markets', [market('A'), market('kPEPE')])
  const exchange = createExchange(pretend(more), {
    network: net.network,
    ...options,
  })
  return { net, exchange }
}

const kindOf = async (what: Promise<unknown>) => {
  try {
    await what
    return 'fine'
  } catch (error) {
    if (!isExchangeError(error)) throw error
    return [error.kind, error.said, error.retryAfterMs]
  }
}
const asIs = (answer: any) => answer
const no = (status: number, headers = {}, body = '<html>') =>
  new Response(body, { status, headers })

describe('a no', () => {
  it.each([
    [429, { 'Retry-After': '3' }, ['busy', null, 3000]],
    [429, {}, ['busy', null, 10_000]],
    [451, {}, ['region', null, null]],
    [401, {}, ['key', null, null]],
    [400, {}, ['refused', null, null]],
    [502, {}, ['network', null, null]],
    [200, {}, ['unreadable', null, null]],
  ])('with a %i %j is a %j', async (status, headers, kind) => {
    const { net, exchange } = start()
    net.answer('AUSD', no(status, headers))
    expect(await kindOf(exchange.book(market('A')))).toEqual(kind)
  })

  it('can come with a 200, in words of its own (OKX, ByBit)', async () => {
    const { net, exchange } = start({
      refusal: (_, answer) =>
        answer.code === '0' ? null : { kind: 'region', said: answer.msg },
    })
    net.answer('AUSD', { code: '51155', msg: 'not in your country' })
    expect(await kindOf(exchange.book(market('A')))).toEqual([
      'region',
      'not in your country',
      null,
    ])
  })

  it('is a network error when nobody answers, and unreadable when it changed', async () => {
    const { net, exchange } = start({
      ticker: () => ({ to: '/ticker', read: (answer) => answer.data.last }),
    })
    expect(await kindOf(exchange.book(market('A')))).toEqual([
      'network',
      null,
      null,
    ])
    net.answer('/ticker', { something: 'else' })
    expect(await kindOf(exchange.ticker(market('A')))).toEqual([
      'unreadable',
      null,
      null,
    ])
  })

  it('to being asked too often holds everybody else back', async () => {
    const { net, exchange } = start()
    net.answer('AUSD', no(429, { 'Retry-After': '0.1' }))
    net.answer('BUSD', { bids: [], asks: [] })
    await kindOf(exchange.book(market('A')))
    const began = Date.now()
    await exchange.book(market('B'))
    expect(Date.now() - began).toBeGreaterThanOrEqual(90)
  })

  describe('that is over in a moment', () => {
    const busyFor = (retryAfterMs: number) =>
      start({
        refusal: (status) =>
          status === 429 ? { kind: 'busy', retryAfterMs } : null,
      })
    const book = { bids: [], asks: [] }

    it('is waited for, and nobody hears of it', async () => {
      const { net, exchange } = busyFor(20)
      net.answer('AUSD', no(429), no(429), book)
      const began = Date.now()
      expect(await kindOf(exchange.book(market('A')))).toBe('fine')
      expect(Date.now() - began).toBeGreaterThanOrEqual(35)
      expect(net.asked).toHaveLength(3)
    })

    it('is told when it goes on', async () => {
      const { net, exchange } = busyFor(20)
      net.answer('AUSD', no(429))
      const busy = ['busy', null, 20]
      expect(await kindOf(exchange.book(market('A')))).toEqual(busy)
      expect(net.asked).toHaveLength(4)
    })

    it('is told at once when it takes longer', async () => {
      const { net, exchange } = busyFor(60_000)
      net.answer('AUSD', no(429))
      const busy = ['busy', null, 60_000]
      expect(await kindOf(exchange.book(market('A')))).toEqual(busy)
      expect(net.asked).toHaveLength(1)
    })
  })
})

describe('a no with something behind it', () => {
  type Ask = ReturnType<NonNullable<ExchangeFile['markets']>>[number]
  const waits = ([days, ...shorter]: Array<number>): Ask => ({
    to: `/wait?${days}`,
    read: asIs,
    orElse: (said) =>
      said !== 'too long'
        ? null
        : shorter.length > 0
          ? waits(shorter)
          : { answer: [market('NONE')] },
  })
  const asked = (days: Array<number>, ...answers: Array<unknown>) => {
    const { net, exchange } = start({ markets: () => [waits(days)] })
    net.answer('/wait', ...answers)
    return { net, all: exchange.markets() }
  }
  const tooLong = () => no(400, {}, 'too long')

  it('is asked again the way its file says', async () => {
    const { net, all } = asked([30, 7, 1], tooLong, tooLong, [market('A')])
    expect((await all).map(({ base }) => base)).toEqual(['A'])
    expect(net.asked.map((url) => url.split('?')[1])).toEqual(['30', '7', '1'])
  })

  it('may be an answer after all', async () => {
    const { net, all } = asked([30], tooLong)
    expect((await all).map(({ base }) => base)).toEqual(['NONE'])
    expect(net.asked).toHaveLength(1)
  })

  it('is a no for any other reason, and never asked twice for trouble', async () => {
    const other = asked([30, 7], no(400, {}, 'not you'))
    expect(await kindOf(other.all)).toEqual(['refused', 'not you', null])
    expect(other.net.asked).toHaveLength(1)
    const trouble = asked([30, 7], no(502, {}, 'too long'))
    expect(await kindOf(trouble.all)).toEqual(['network', 'too long', null])
    expect(trouble.net.asked).toHaveLength(1)
  })
})

describe('a list in pages', () => {
  const paged = (): Partial<ExchangeFile> => ({
    markets: () => [
      {
        to: '/pages',
        next: ({ then }) => (then ? `/pages?${then}` : null),
        read: (all) => all.flatMap(({ list }: { list: unknown }) => list),
      },
    ],
  })

  it('is all of them, in order', async () => {
    const { net, exchange } = start(paged())
    net
      .answer('/pages?2', { list: [market('B')], then: '3' })
      .answer('/pages?3', { list: [market('C')] })
      .answer('/pages', { list: [market('A')], then: '2' })
    const all = await exchange.markets()
    expect(all.map(({ base }) => base)).toEqual(['A', 'B', 'C'])
    expect(net.asked).toHaveLength(3)
  })

  it('may be told where a page came from, when its answer does not say', async () => {
    const { net, exchange } = start({
      markets: () => [
        {
          to: '/pages?1',
          next: (all: Array<unknown>, to) =>
            all.length > 0 ? `/pages?${Number(to.split('?')[1]) + 1}` : null,
          read: (all: Array<Array<any>>) => all.flat(),
        },
      ],
    })
    net
      .answer('/pages?1', [market('A')])
      .answer('/pages?2', [market('B')])
      .answer('/pages?3', [])
    expect((await exchange.markets()).map(({ base }) => base)).toEqual([
      'A',
      'B',
    ])
  })

  it('is none of them when one is missing', async () => {
    const { net, exchange } = start(paged())
    net
      .answer('/pages?2', no(451))
      .answer('/pages', { list: [market('A')], then: '2' })
    expect(await kindOf(exchange.markets())).toEqual(['region', null, null])
  })

  it('that never ends is not a list', async () => {
    const { net, exchange } = start({
      ...paged(),
      budget: { weight: 10_000, perMs: 1_000 },
    })
    net.answer('/pages', { list: [market('A')], then: '2' })
    expect(await kindOf(exchange.markets())).toEqual(['unreadable', null, null])
    expect(net.asked).toHaveLength(100)
  })
})

describe('a request', () => {
  it('goes out once when it is asked twice at the same time', async () => {
    const { net, exchange } = start()
    net.answer('AUSD', { bids: [[1, 1]], asks: [] })
    const [one, two] = await Promise.all([
      exchange.book(market('A')),
      exchange.book(market('A')),
    ])
    expect(net.asked).toHaveLength(1)
    expect(one.bids).toEqual(two.bids)
    await exchange.book(market('A'))
    expect(net.asked).toHaveLength(2)
  })

  it('takes its weight out of the budget', async () => {
    const { net, exchange } = start({
      budget: { weight: 10, perMs: 80 },
      book: (of) => ({ to: `/${of.id}`, weight: 5, read: (answer) => answer }),
    })
    net.answer('USD', { bids: [], asks: [] })
    const all = ['A', 'B', 'C'].map((base) => exchange.book(market(base)))
    await wait(30)
    expect(net.asked).toHaveLength(2)
    await Promise.all(all)
    expect(net.asked).toHaveLength(3)
  })

  it('does not leave a web page that may not read the answer', async () => {
    const more: Partial<ExchangeFile> = {
      book: (of) => ({
        to: `/${of.id}`,
        weight: 1,
        needsApp: true,
        read: asIs,
      }),
    }
    const inApp = start(more)
    inApp.net.answer('USD', { bids: [], asks: [] })
    await inApp.exchange.book(market('A'))
    const { network } = inApp.net
    const { exchange } = start(more, {
      network: { ...network, isWebPage: true },
    })
    expect(await kindOf(exchange.book(market('A')))).toEqual([
      'needs-app',
      null,
      null,
    ])
    expect(inApp.net.asked).toHaveLength(1)
  })

  it('may have an answer for a web page that cannot have the real one', async () => {
    const more: Partial<ExchangeFile> = {
      book: (of) => ({
        to: `/${of.id}`,
        needsApp: { answers: { all: [] } },
        read: ({ all }) => ({ bids: all, asks: all }),
      }),
    }
    const { net } = start()
    const { exchange } = start(more, {
      network: { ...net.network, isWebPage: true },
    })
    expect(await exchange.book(market('A'))).toMatchObject({ bids: [] })
    expect(net.asked).toEqual([])
  })

  it('has no test network where there is none', () => {
    expect(() => start({}, { paper: true })).toThrow('no test network')
  })

  it('may ask a test network something else (HTX)', async () => {
    const site: Partial<ExchangeFile> = {
      rest: ({ paper }) => (paper ? 'https://try.test' : 'https://real.test'),
      ticker: () => ({ to: '/old', read: ({ last }) => ({ last }) }),
      atPractice: {
        ticker: () => ({ to: '/new', read: ({ px }) => ({ last: px }) }),
      },
    }
    const real = start(site)
    real.net.answer('/old', { last: 1 })
    expect(await real.exchange.ticker(market('A'))).toMatchObject({ last: 1 })
    const practice = start(site, { paper: true })
    practice.net.answer('https://try.test/new', { px: 2 })
    expect(await practice.exchange.ticker(market('A'))).toMatchObject({
      last: 2,
    })
  })
})

describe('what it lists', () => {
  const name = { base: 'A', quote: 'USD' }

  it('is asked for once, and found by name', async () => {
    const { net, exchange } = start()
    expect((await exchange.market(name)).id).toBe('AUSD')
    // An app that writes every name large finds it too.
    const large = { base: 'KPEPE', quote: 'USD' }
    expect((await exchange.market(large)).id).toBe('kPEPEUSD')
    expect(await kindOf(exchange.market({ ...name, base: 'B' }))).toEqual([
      'unlisted',
      null,
      null,
    ])
    expect(net.asked).toHaveLength(1)
  })

  it('may still be on its way out of a storage', async () => {
    const kept = keptList(pretend(), [market('OLD')])
    const { net, exchange } = start({}, { markets: wait(5).then(() => kept) })
    expect((await exchange.market({ ...name, base: 'OLD' })).id).toBe('OLDUSD')
    expect(await exchange.markets()).toHaveLength(1)
    expect(net.asked).toHaveLength(0)
    const none = start({}, { markets: Promise.reject(new Error('locked')) })
    expect((await none.exchange.market(name)).id).toBe('AUSD')
  })

  it('is asked for again when a new coin is not in an old list', async () => {
    const at = Date.now() - 120_000
    const saved: Array<number> = []
    const { net, exchange } = start(
      {},
      {
        markets: keptList(pretend(), [market('OLD')], { at }),
        onMarkets: ({ list }) => saved.push(list.length),
      },
    )
    expect((await exchange.market({ ...name, base: 'OLD' })).id).toBe('OLDUSD')
    expect(net.asked).toHaveLength(0)
    expect((await exchange.market(name)).id).toBe('AUSD')
    expect(saved).toEqual([2])
  })

  it('is another one where the exchange is another one (Binance.US)', async () => {
    const saved: Array<KeptMarkets> = []
    const { net, exchange } = start(
      {
        rest: ({ region }) =>
          region === 'US' ? 'https://us.test' : 'https://pretend.test',
      },
      {
        markets: Promise.resolve({
          list: [market('YANKEE')],
          at: Date.now(),
          from: 'https://us.test',
        }),
        onMarkets: (kept) => saved.push(kept),
      },
    )
    // What was kept there is not listed here.
    expect(await kindOf(exchange.market({ ...name, base: 'YANKEE' }))).toEqual([
      'unlisted',
      null,
      null,
    ])
    expect(saved).toMatchObject([{ from: 'https://pretend.test' }])
    exchange.setRegion('US')
    expect((await exchange.markets()).map(({ id }) => id)).toEqual([
      'YANKEEUSD',
    ])
    expect(await kindOf(exchange.market(name))).toEqual([
      'unlisted',
      null,
      null,
    ])
    exchange.setRegion(null)
    expect((await exchange.market(name)).id).toBe('AUSD')
    expect(net.asked).toEqual(['https://pretend.test/markets'])
  })

  it('goes to where it was asked, when somebody moves meanwhile', async () => {
    const saved: Array<KeptMarkets> = []
    const { net, exchange } = start(
      { rest: ({ region }) => `https://${region ?? 'home'}.test` },
      { onMarkets: (kept) => saved.push(kept) },
    )
    net.answer('/markets', [market('A'), market('kPEPE')], [market('YANKEE')])
    const here = exchange.markets()
    await until(() => net.asked.length > 0)
    exchange.setRegion('US')
    const there = exchange.markets()
    expect(await here).toHaveLength(2)
    expect(await there).toHaveLength(1)
    expect(saved.map(({ from, list }) => [from, list.length])).toEqual([
      ['https://home.test', 2],
      ['https://US.test', 1],
    ])
  })

  it('stays as it was when a new one cannot be had', async () => {
    const { net, exchange } = start(
      {},
      { markets: keptList(pretend(), [market('OLD')], { at: 1 }) },
    )
    net.answer('/markets', no(500))
    expect(await exchange.markets()).toHaveLength(1)
  })

  it('does not hold up a chart the file is sure about', async () => {
    const { net, exchange } = start({ guess: (base) => market(base) })
    exchange.watchTicker({ base: 'NEW', quote: 'USD' }, () => {})
    await until(() => net.sockets.length > 0 && net.socket.sent.length > 0)
    expect(net.socket.asked).toEqual(['+ticker:NEWUSD'])
    exchange.close()
  })

  it('asks for the list behind a chart that did not wait for it', async () => {
    let isKept = false
    const { net, exchange } = start(
      { guess: (base) => market(base) },
      { onMarkets: () => (isKept = true) },
    )
    net.answer('/markets', [market('BTC')])
    exchange.watchTicker({ base: 'BTC', quote: 'USD' }, () => {})
    await until(() => isKept)
    expect(await exchange.markets()).toHaveLength(1)
    exchange.close()
  })

  it('does not guess at a kind that nobody asked for', async () => {
    const { net, exchange } = start(
      { kinds: ['spot', 'perp'], guess: (base) => market(base) },
      { kinds: ['perp'] },
    )
    exchange.watchTicker({ base: 'NEW', quote: 'USD' }, () => {})
    await until(() => net.asked.length > 0)
    expect(net.sockets).toHaveLength(0)
    exchange.close()
  })

  it('tells a watch that waits for it how it went', async () => {
    const { net, exchange } = start()
    const states: Array<string> = []
    exchange.watchTicker(
      { base: 'NOPE', quote: 'USD' },
      () => {},
      ({ is }) => states.push(is),
    )
    await until(() => states.includes('refused'))
    expect(states).toEqual(['starting', 'refused'])
    expect(net.sockets).toHaveLength(0)
    exchange.close()
  })
})
