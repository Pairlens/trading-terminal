// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/** Asking for topics: how many at once, on which connection, how fast. */
import { afterEach, describe, expect, it } from 'bun:test'
import { createExchange } from '../core/exchange'
import { FakeNet, market, plainSocket, pretend, until, wait } from './pretend'
import type { Exchange } from '../core/exchange'
import type { ExchangeFile, News, SocketRule } from '../format'

let open: Exchange | null = null
afterEach(() => open?.close())

function start(
  rule: Partial<SocketRule> = {},
  more: Partial<ExchangeFile> = {},
) {
  const net = new FakeNet()
  const troubles: Array<string> = []
  const exchange = createExchange(
    pretend({ sockets: { public: { ...plainSocket, ...rule } }, ...more }),
    {
      network: net.network,
      onTrouble: (error) => troubles.push(error.kind),
    },
  )
  open = exchange
  const watch = (base: string) => {
    const heard: Array<number> = []
    const states: Array<string> = []
    const stop = exchange.watchTicker(
      market(base),
      ({ last }) => heard.push(last),
      ({ is }) => states.push(is),
    )
    return { heard, states, stop }
  }
  return { net, exchange, watch, troubles }
}

const price = (base: string, last: number): News => ({
  on: `ticker:${base}USD`,
  ticker: { last },
})

describe('topics', () => {
  it('are asked for together, and once however many watch', async () => {
    const { net, watch } = start()
    const [a, , again] = [watch('A'), watch('B'), watch('A')]
    await until(() => net.sockets.length > 0 && net.socket.sent.length > 0)
    expect(net.sockets).toHaveLength(1)
    expect(net.socket.sent).toEqual(['{"join":["ticker:AUSD","ticker:BUSD"]}'])

    net.socket.says(price('A', 5))
    expect([a.heard, again.heard]).toEqual([[5], [5]])
    expect(a.states).toEqual(['starting', 'live'])

    // Whoever comes later hears the last one at once.
    expect(watch('A').heard).toEqual([5])
  })

  it('are given back when the last one leaves', async () => {
    const { net, watch } = start()
    const [a, again] = [watch('A'), watch('A')]
    await until(() => net.sockets.length > 0 && net.socket.sent.length > 0)
    a.stop()
    a.stop()
    await wait(20)
    expect(net.socket.asked).toEqual(['+ticker:AUSD'])
    again.stop()
    await until(() => net.socket.sent.length > 1)
    expect(net.socket.asked).toEqual(['+ticker:AUSD', '-ticker:AUSD'])
  })

  it('stay when somebody leaves and comes back in the same moment', async () => {
    const { net, watch } = start()
    const a = watch('A')
    await until(() => net.sockets.length > 0 && net.socket.sent.length > 0)
    a.stop()
    watch('A')
    await wait(30)
    expect(net.socket.asked).toEqual(['+ticker:AUSD'])
  })

  it('open another connection when one is full (MEXC: 30)', async () => {
    const { net, watch } = start({ room: 2 })
    const all = ['A', 'B', 'C', 'D', 'E'].map(watch)
    await until(() => net.sockets.length === 3)
    await wait(20)
    expect(net.sockets.map((socket) => socket.asked.length)).toEqual([2, 2, 1])
    // A place that comes free is used again.
    all[0].stop()
    watch('F')
    await wait(30)
    expect(net.sockets).toHaveLength(3)
    expect(net.sockets[0].asked).toContain('+ticker:FUSD')
  })

  it('go out in frames of the size it takes, at its pace', async () => {
    const { net, watch } = start({
      perFrame: 2,
      pace: { frames: 2, perMs: 60 },
    })
    'ABCDEF'.split('').forEach(watch)
    await until(() => net.sockets.length > 0 && net.socket.sent.length === 2)
    await wait(20)
    expect(net.socket.sent).toHaveLength(2)
    await until(() => net.socket.sent.length === 3)
    expect(net.socket.asked).toHaveLength(6)
  })

  it('take the place of all others where a frame does that (Upbit)', async () => {
    const { net, watch } = start({
      replaces: true,
      pace: { frames: 1, perMs: 60 },
      leave: () => {
        throw new Error('Nobody asks for this')
      },
    })
    const [a, b] = [watch('A'), watch('B')]
    await until(() => net.sockets.length > 0 && net.socket.sent.length > 0)
    expect(net.socket.sent).toEqual(['{"join":["ticker:AUSD","ticker:BUSD"]}'])
    // While it waits for its turn, more comes and goes. One frame says it all.
    a.stop()
    await wait(20)
    watch('C')
    await until(() => net.socket.sent.length > 1)
    await wait(80)
    expect(net.socket.sent.slice(1)).toEqual([
      '{"join":["ticker:BUSD","ticker:CUSD"]}',
    ])
    net.socket.says(price('B', 3))
    expect(b.heard).toEqual([3])

    net.socket.drops()
    await until(() => net.sockets.length === 2 && net.socket.sent.length > 0)
    expect(net.socket.sent).toEqual(['{"join":["ticker:BUSD","ticker:CUSD"]}'])
  })

  it('are all asked for again on a new connection', async () => {
    const { net, watch } = start()
    const a = watch('A')
    watch('B')
    await until(() => net.sockets.length > 0 && net.socket.sent.length > 0)
    net.socket.says(price('A', 1))
    net.socket.drops()
    await until(() => a.states.includes('waiting'))
    await until(() => net.sockets.length === 2 && net.socket.sent.length > 0)
    expect(net.socket.asked).toEqual(['+ticker:AUSD', '+ticker:BUSD'])
    net.socket.says(price('A', 2))
    expect(a.heard).toEqual([1, 2])
    expect(a.states).toEqual(['starting', 'live', 'waiting', 'live'])
  })

  it('are not asked for again after a no', async () => {
    const { net, watch } = start()
    const a = watch('A')
    const b = watch('B')
    await until(() => net.sockets.length > 0 && net.socket.sent.length > 0)
    net.socket.says({ on: 'ticker:AUSD', refused: 'no such thing' })
    net.socket.says(price('B', 3))
    expect(a.states.at(-1)).toBe('refused')
    expect(b.heard).toEqual([3])
  })
})

describe('a connection', () => {
  it('asks for its address first where one is handed out (KuCoin)', async () => {
    const { net, watch } = start({
      url: () => ({
        to: '/token',
        method: 'POST',
        read: (answer) => ({ url: `wss://given.test/${answer.token}` }),
      }),
      waits: true,
      read: (frame) => (frame.type === 'welcome' ? ['ready'] : [frame]),
    })
    net.answer('/token', { token: 'one' }, { token: 'two' })
    const a = watch('A')
    await until(() => net.sockets.length === 1)
    await wait(30)
    // Nothing is asked before it said hello.
    expect(net.socket.sent).toEqual([])
    net.socket.says({ type: 'welcome' })
    await until(() => net.socket.sent.length > 0)
    expect(net.socket.url).toBe('wss://given.test/one')
    net.socket.says(price('A', 1))
    expect(a.heard).toEqual([1])

    net.socket.drops()
    await until(() => net.sockets.length === 2)
    expect(net.socket.url).toBe('wss://given.test/two')
  })

  it('asks for its address again before that ends (Binance futures)', async () => {
    const { net, watch } = start({
      url: () => ({
        to: '/token',
        method: 'POST',
        read: ({ url }) => ({ url, againEveryMs: 20 }),
      }),
    })
    const [one, two] = [{ url: 'wss://one' }, { url: 'wss://two' }]
    const asked = () => net.asked.filter((url) => url.endsWith('/token')).length
    net.answer('/token', one, one, new Response('', { status: 500 }), two)
    watch('A')
    await until(() => asked() === 2)
    await wait(5)
    // The same one is good for longer, and nothing moves.
    expect(net.sockets).toHaveLength(1)
    expect(net.socket.closed).toBe(false)
    await until(() => asked() === 3)
    await wait(5)
    // One try that fails is no reason to leave either.
    expect(net.socket.closed).toBe(false)
    expect(net.sockets).toHaveLength(1)
  })

  it('goes to the new address when it gets another one', async () => {
    const { net, watch } = start({
      url: () => ({
        to: '/token',
        read: ({ url }) => ({ url, againEveryMs: 20 }),
      }),
    })
    net.answer('/token', { url: 'wss://one' }, { url: 'wss://two' })
    const { states } = watch('A')
    await until(() => net.sockets.length > 1)
    expect(net.sockets.map(({ url }) => url)).toEqual([
      'wss://one',
      'wss://two',
    ])
    expect(net.sockets[0].closed).toBe(true)
    await until(() => states.at(-1) === 'live')
  })

  describe('at an address that can go on (MEXC)', () => {
    const begin = (againEveryMs: number) => {
      const made = start({
        url: () => ({
          to: '/token',
          method: 'POST',
          read: ({ url }) => ({
            url,
            againEveryMs,
            keep: { to: `/keep?${url}`, method: 'PUT', read: () => null },
          }),
        }),
      })
      made.net.answer('/token', { url: 'wss://one' }, { url: 'wss://two' })
      const asked = (part: string) =>
        made.net.asked.filter((url) => url.includes(part)).length
      return { ...made, asked }
    }
    const urls = ({ sockets }: FakeNet) => sockets.map(({ url }) => url)
    const gone = () => new Response('{"code":1}', { status: 400 })
    const busy = () => new Response('', { status: 500 })

    it('asks for more time, and stays when nobody answers', async () => {
      const { net, watch, asked } = begin(20)
      net.answer('/keep', {}, busy, {})
      watch('A')
      await until(() => asked('/keep?wss://one') >= 2)
      await wait(5)
      expect(urls(net)).toEqual(['wss://one'])
      expect(net.socket.closed).toBe(false)
      expect(asked('/token')).toBe(1)
    })

    it('goes to another one when this one is over', async () => {
      const { net, watch, asked } = begin(20)
      net.answer('/keep', gone)
      watch('A')
      await until(() => net.sockets.length > 1)
      expect(urls(net)).toEqual(['wss://one', 'wss://two'])
      expect(asked('/token')).toBe(2)
    })

    it('comes back to it after a break, when it had let us in', async () => {
      const { net, watch, asked } = begin(60_000)
      net.answer('/keep', {})
      watch('A')
      await until(() => net.sockets.length > 0 && net.socket.sent.length > 0)
      net.socket.says({ on: 'ticker:AUSD', ticker: { last: 1 } })
      net.socket.drops()
      await until(() => net.sockets.length > 1)
      expect(urls(net)).toEqual(['wss://one', 'wss://one'])
      // It has not said a word this time, so it is not tried a third time.
      net.socket.drops()
      await until(() => net.sockets.length > 2, 5_000)
      expect(urls(net).at(-1)).toBe('wss://two')
      expect([asked('/token'), asked('/keep')]).toEqual([2, 1])
    }, 10_000)
  })

  it('answers a server that pings (HTX), and remembers what it was told (Bitfinex)', async () => {
    const { net, watch } = start({
      read: (frame, line) => {
        if (frame.ping) {
          line.answer(`{"pong":${frame.ping}}`)
          return []
        }
        if (frame.channel) {
          line.notes.set(String(frame.number), frame.channel)
          return []
        }
        const on = line.notes.get(String(frame.number)) as string
        return on ? [{ on, ticker: { last: frame.last } }] : []
      },
    })
    const a = watch('A')
    await until(() => net.sockets.length > 0 && net.socket.sent.length > 0)
    net.socket.says(
      { ping: 7 },
      { channel: 'ticker:AUSD', number: 12 },
      { number: 12, last: 4 },
    )
    expect(net.socket.sent.at(-1)).toBe('{"pong":7}')
    expect(a.heard).toEqual([4])

    // The next connection has numbers of its own.
    net.socket.drops()
    await until(() => net.sockets.length === 2 && net.socket.sent.length > 0)
    net.socket.says({ number: 12, last: 5 })
    expect(a.heard).toEqual([4])
  })

  it('is given up when the exchange says that it ends', async () => {
    const { net, watch } = start()
    const a = watch('A')
    await until(() => net.sockets.length > 0 && net.socket.sent.length > 0)
    const [first] = net.sockets
    first.says({ lost: 'maintenance' })
    expect(first.closed).toBe(true)
    await until(() => net.sockets.length === 2)
    expect(a.states).toContain('waiting')
  })

  it('survives a frame nobody can read, and says so', async () => {
    const { net, watch, troubles } = start({
      read: (frame) => {
        if (frame === 'word') throw new Error('what?')
        return [frame]
      },
    })
    const a = watch('A')
    await until(() => net.sockets.length > 0 && net.socket.sent.length > 0)
    net.socket.says('word', '{broken', price('A', 6))
    expect(troubles).toEqual(['unreadable', 'unreadable'])
    expect(a.heard).toEqual([6])
  })

  it('moves when another country has another address', async () => {
    const { net, watch, exchange } = start({
      url: ({ region }) => `wss://${region === 'US' ? 'us' : 'eu'}.test`,
    })
    const a = watch('A')
    await until(() => net.sockets.length === 1)
    exchange.setRegion('ES')
    await wait(20)
    expect(net.sockets).toHaveLength(1)
    exchange.setRegion('US')
    await until(() => net.sockets.length === 2 && net.socket.sent.length > 0)
    expect(net.socket.url).toBe('wss://us.test')
    net.socket.says(price('A', 1))
    expect(a.heard).toEqual([1])
  })

  it('ends with the exchange, for good', async () => {
    const { net, watch, exchange } = start()
    const a = watch('A')
    await until(() => net.sockets.length === 1)
    exchange.close()
    net.socket.says(price('A', 1))
    expect(net.socket.closed).toBe(true)
    expect(a.heard).toEqual([])
    expect(() => watch('B')).toThrow('closed')
    expect(exchange.markets()).rejects.toThrow('closed')
  })
})
