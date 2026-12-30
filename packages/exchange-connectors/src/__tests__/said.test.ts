// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/** Orders and questions that go over a connection and not by request. */
import { afterEach, describe, expect, it } from 'bun:test'
import { createExchange } from '../core/exchange'
import { exact, writeJson } from '../core/json'
import {
  FakeNet,
  market,
  plainSocket,
  pretend,
  pretendAccount,
  until,
  wait,
} from './pretend'
import type { Exchange } from '../core/exchange'
import type { AccountFile, Look, News, OrderNews } from '../format'
import type { AccountOrder, Order } from '../types'

let open: Exchange | null = null
afterEach(() => open?.close())

const A = market('A', { kind: 'perp', settle: 'USD' })
const order: Order = {
  id: '1',
  mode: 'live',
  market: A,
  side: 'buy',
  type: 'limit',
  size: { coins: '2' },
  price: '10',
}
const row = (id: string, more: Partial<OrderNews> = {}): OrderNews => ({
  id,
  marketId: 'AUSD',
  side: 'buy',
  type: 'limit',
  price: '10',
  size: '2',
  filled: '0',
  state: 'open',
  ...more,
})

const list = {
  name: 'list',
  ask: 'list',
  socket: 'look',
  anew: true,
} as const
const openOrders: Look<Array<OrderNews>> = {
  topic: list,
  read: (news: News) =>
    typeof news === 'object' && 'orders' in news ? news.orders : undefined,
}

function start(more: Partial<AccountFile> = {}) {
  const net = new FakeNet()
    .answer('/markets', [A])
    .answer('/door', { token: 'one' }, { token: 'two' })
  let againEveryMs: number | undefined
  const door = {
    ...plainSocket,
    url: () => ({
      to: '/door',
      read: ({ token }: { token: string }) => ({
        url: 'wss://door.test',
        token,
        againEveryMs,
      }),
    }),
  }
  const exchange = createExchange(
    pretend({
      sockets: { public: plainSocket, account: door, look: door },
      refusal: (_, { no }) => (no ? { kind: 'refused', said: no } : null),
      account: pretendAccount({
        place: (out) => ({
          socket: 'account',
          frame: (number, { token }) =>
            writeJson({
              place: out.id,
              size: exact(out.size),
              number,
              token,
            }),
          read: ({ id }) => ({ id }),
        }),
        openOrders: () => openOrders,
        streamsOpenOrders: undefined,
        watch: () => [{ name: 'orders', ask: 'orders', socket: 'account' }],
        ...more,
      }),
    }),
    { network: net.network },
  )
  open = exchange
  const said = () =>
    net.sockets.flatMap(({ sent }) =>
      sent.map((frame) => JSON.parse(frame)).filter(({ place }) => place),
    )
  return {
    net,
    said,
    account: exchange.connect({ key: { word: 'secret' } }),
    refreshEvery: (ms: number) => (againEveryMs = ms),
  }
}

describe('what is said on a connection', () => {
  it('has the token of its door, and gets the answer that is its own', async () => {
    const { net, account, said } = start()
    const [one, two] = ['1', '2'].map((id) =>
      account.placeOrder({ ...order, id }),
    )
    await until(() => said().length === 2)
    const [first, second] = said()
    expect(first).toMatchObject({ place: 'own-1', size: 2, token: 'one' })
    expect(second.number).not.toBe(first.number)
    // The second one is answered first.
    net.socket.says(
      { answers: second.number, said: { id: 'b' } },
      { answers: first.number, said: { no: 'Too late' } },
      { answers: 999, said: { id: 'of somebody else' } },
    )
    expect(await two).toMatchObject({ state: 'accepted', id: 'b' })
    expect(await one).toMatchObject({
      state: 'refused',
      error: { said: 'Too late' },
    })
    expect(net.sockets).toHaveLength(1)
  })

  it('is never said twice, and looked for when the line broke', async () => {
    const { net, account, said } = start()
    net.answer('/order', { order: row('77') })
    const placed = account.placeOrder(order)
    await until(() => said().length === 1)
    net.socket.drops()
    expect(await placed).toMatchObject({ state: 'accepted', id: '77' })
    expect(said()).toHaveLength(1)
  })

  it('did not arrive when it never left', async () => {
    const { net, account, said } = start()
    net.refuseSockets = true
    expect(await account.placeOrder(order)).toMatchObject({
      state: 'refused',
      error: { kind: 'network' },
    })
    expect(said()).toEqual([])
    // Nobody had to be asked about it.
    expect(net.asked.some((url) => url.includes('/order'))).toBe(false)
  })

  it('goes by the newest token while the connection stays', async () => {
    const { net, account, said, refreshEvery } = start()
    refreshEvery(20)
    account.watchOrders(() => {})
    await until(() => net.asked.filter((url) => /door/.test(url)).length > 1)
    await wait(2)
    const placed = account.placeOrder(order)
    await until(() => said().length === 1)
    expect(said()[0].token).toBe('two')
    net.socket.says({ answers: said()[0].number, said: { id: 'a' } })
    expect(await placed).toMatchObject({ state: 'accepted' })
    expect(net.sockets).toHaveLength(1)
  })
})

describe('a question that is listening for a moment', () => {
  it('begins to listen anew each time', async () => {
    const { net, account } = start()
    const answer = async (orders: Array<OrderNews>, frames: number) => {
      const asked = account.openOrders()
      await until(() => (net.sockets.at(-1)?.sent.length ?? 0) >= frames)
      net.socket.says({ on: 'list', joined: true }, { on: 'list', orders })
      return (await asked).map(({ id }) => id)
    }
    expect(await answer([row('a')], 1)).toEqual(['a'])
    expect(await answer([row('b')], 3)).toEqual(['b'])
    expect(net.sockets).toHaveLength(1)
    expect(net.socket.asked.slice(0, 3)).toEqual(['+list', '-list', '+list'])
  })

  it('throws at a no and when nobody is there', async () => {
    const { net, account } = start()
    const asked = account.openOrders()
    await until(() => net.sockets.length > 0 && net.socket.sent.length > 0)
    net.socket.says({ on: 'list', refused: 'Not now', kind: 'network' })
    await expect(asked).rejects.toMatchObject({ kind: 'network' })
    const again = account.openOrders()
    await until(() => net.socket.sent.length > 2)
    net.socket.drops()
    await expect(again).rejects.toMatchObject({ kind: 'network' })
  })
})

describe('an exchange that forgets', () => {
  /** An order that waited is not in the list any more after a cut. */
  async function gone(more: Partial<AccountFile>) {
    const { net, account } = start({
      openOrders: () => ({
        asks: [{ to: '/open', read: (answer) => answer }],
        read: ([answer]: [Array<OrderNews>]) => answer,
      }),
      ...more,
    })
    net.answer('/open', [row('a')], []).answer('/order', { order: null })
    const heard: Array<AccountOrder> = []
    account.watchOrders((each) => heard.push(each))
    for (const times of [1, 2]) {
      await until(
        () => net.sockets.length === times && net.socket.sent.length > 0,
      )
      net.socket.says({ on: 'orders', joined: true })
      await until(
        () => net.asked.filter((url) => /open/.test(url)).length === times,
      )
      await wait(5)
      if (times === 1) net.socket.drops()
    }
    await until(() => net.asked.some((url) => /order\?/.test(url)))
    await wait(20)
    return heard.map(({ id, state }) => [id, state])
  }

  it('means that an order was taken back when nobody knows it any more', async () => {
    expect(await gone({ forgets: true })).toEqual([['a', 'cancelled']])
    expect(await gone({})).toEqual([])
  })
})

describe('a number that has to be a number', () => {
  it('keeps its digits, whatever its size', () => {
    expect(
      writeJson({
        a: exact('0.00000001'),
        b: exact('123456789012345678.5'),
        c: '#1',
        d: [exact('5')],
      }),
    ).toBe('{"a":0.00000001,"b":123456789012345678.5,"c":1,"d":[5]}')
    expect(writeJson({ said: 'order "#5" of 6' })).toBe(
      '{"said":"order \\"#5\\" of 6"}',
    )
  })
})
