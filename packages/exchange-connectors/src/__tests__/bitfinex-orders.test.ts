// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Accounts and orders at Bitfinex. Its messages are the ones of its manual with
 * the numbers of each case, and the signatures are made here a second time.
 */
import { createHmac } from 'node:crypto'
import { afterEach, describe, expect, it } from 'bun:test'
import { createExchange } from '../core/exchange'
import { bitfinex } from '../exchanges/bitfinex'
import { FakeNet, keptList, until, wait } from './pretend'
import type { Exchange } from '../core/exchange'
import type { AccountOrder, Balance, Market, Order } from '../types'

const key = { apiKey: 'my-key', secret: 'my-secret' }
const ID = '6d1b345e-2821-40e2-ad83-4ecb18a06876'
/** What Bitfinex gets to see of that. */
const CID = Number(bitfinex.account!.ownId(ID))
const API = 'https://api.bitfinex.com/v2/auth/'
const AT = 1_798_605_000_000

const btc: Market = {
  id: 'tBTCUSD',
  kind: 'spot',
  base: 'BTC',
  quote: 'USD',
  open: true,
  price: { figures: 5, decimals: 8, wholeToo: true },
  size: { step: '0.00000001', min: '0.00004', max: '2000.0' },
  contractSize: 1,
}
const shib: Market = { ...btc, id: 'tSHIB:USD', base: 'SHIB' }
const practice: Market = { ...btc, id: 'tTESTBTC:TESTUSD' }

let open: Exchange | null = null
afterEach(() => open?.close())

type Told = {
  id?: number
  cid?: number | null
  symbol?: string
  left?: number
  size?: number
  type?: string
  before?: string | null
  status?: string
  price?: number
  average?: number
  limit?: number
}
/** An order the way it lists them: what a number means is where it stands. */
const row = ({
  id = 1747566428,
  cid = CID,
  symbol = 'tBTCUSD',
  size = 0.01,
  left = size,
  type = 'EXCHANGE LIMIT',
  before = null,
  status = 'ACTIVE',
  price = 49_000,
  average = 0,
  limit = 0,
}: Told = {}) => [
  ...[id, null, cid, symbol, AT, AT + 5, left, size, type, before, null, null],
  ...[0, status, null, null, price, average, 0, limit, null, null, null, 0, 0],
  ...[null, null, null, 'API>BFX', null, null, null],
]

const notice = (about: string, what: unknown, state = 'SUCCESS', said = '') => [
  AT,
  about,
  null,
  null,
  what,
  null,
  state,
  said,
]
const no = (code: number, said: string) =>
  new Response(JSON.stringify(['error', code, said]), { status: 500 })

function start({ paper = false } = {}) {
  const net = new FakeNet().answer('/w/order/submit', notice('on-req', [row()]))
  const exchange = createExchange(bitfinex, {
    network: { ...net.network, isWebPage: false },
    paper,
    markets: keptList(bitfinex, paper ? [practice] : [btc, shib], { paper }),
  })
  open = exchange
  const asked = () =>
    net.sent.map(({ url, body }) => [url.replace(API, ''), JSON.parse(body)])
  return { net, exchange, account: exchange.connect({ key }), asked }
}

const limit = {
  id: ID,
  mode: 'live',
  market: btc,
  side: 'buy',
  type: 'limit',
  price: '49000',
  size: { coins: '0.01' },
} as const
const { price: _, ...market } = { ...limit, type: 'market' } as const
const stop = { kind: 'stop', price: '45000' } as const
const target = { kind: 'target', price: '60000' } as const

const hmac = (said: string) =>
  createHmac('sha384', key.secret).update(said).digest('hex')

describe('an order at Bitfinex', () => {
  const buys = { symbol: 'tBTCUSD', amount: '0.01', cid: CID }
  const sells = { ...buys, amount: '-0.01' }
  const cases: Array<[name: string, order: Order, sent: object]> = [
    ['limit', limit, { ...buys, type: 'EXCHANGE LIMIT', price: '49000' }],
    [
      'limit, only as a maker',
      { ...limit, side: 'sell', postOnly: true },
      { ...sells, type: 'EXCHANGE LIMIT', price: '49000', flags: 4096 },
    ],
    [
      'a purchase at market of so many coins',
      market,
      { ...buys, type: 'EXCHANGE MARKET' },
    ],
    [
      'a sale at market',
      { ...market, side: 'sell' },
      { ...sells, type: 'EXCHANGE MARKET' },
    ],
    [
      'a stop that sells at market',
      { ...market, side: 'sell', trigger: stop },
      { ...sells, type: 'EXCHANGE STOP', price: '45000' },
    ],
    [
      'a stop with a price',
      { ...limit, side: 'sell', price: '44900', trigger: stop },
      {
        ...sells,
        type: 'EXCHANGE STOP LIMIT',
        price: '45000',
        price_aux_limit: '44900',
      },
    ],
    [
      'a target, which waits in the book',
      { ...market, side: 'sell', trigger: target },
      { ...sells, type: 'EXCHANGE LIMIT', price: '60000' },
    ],
    [
      'a target with a price below it, which never sells before the target',
      { ...limit, side: 'sell', price: '59000', trigger: target },
      { ...sells, type: 'EXCHANGE LIMIT', price: '60000' },
    ],
    [
      'a target with a price above it, which never sells below the price',
      { ...limit, side: 'sell', price: '61000', trigger: target },
      { ...sells, type: 'EXCHANGE LIMIT', price: '61000' },
    ],
    [
      'a target that buys, with a price above it',
      {
        ...limit,
        price: '41000',
        trigger: { kind: 'target', price: '40000' },
      },
      { ...buys, type: 'EXCHANGE LIMIT', price: '40000' },
    ],
  ]
  for (const [name, order, sent] of cases) {
    it(`sends ${name}`, async () => {
      const { account, asked } = start()
      const result = await account.placeOrder(order)
      expect(result).toMatchObject({ state: 'accepted', id: '1747566428' })
      expect(asked()).toEqual([['w/order/submit', sent]])
    })
  }

  it('says nothing about us, and has no field for it', async () => {
    const { net, account } = start()
    await account.placeOrder(limit)
    const [{ body, headers }] = net.sent
    expect(body).not.toMatch(/meta|aff|code/i)
    expect(Object.keys(headers).sort()).toEqual([
      'Content-Type',
      'bfx-apikey',
      'bfx-nonce',
      'bfx-signature',
    ])
  })

  it('is signed over its path, a number that grows and what it says', async () => {
    const { net, account } = start()
    net.answer('/r/orders', [])
    await account.placeOrder(limit)
    await account.openOrders()
    const nonces = net.sent.map(({ url, body, headers }) => {
      const nonce = headers['bfx-nonce']
      const path = url.replace('https://api.bitfinex.com', '/api')
      expect(headers['bfx-apikey']).toBe('my-key')
      expect(headers['bfx-signature']).toBe(hmac(`${path}${nonce}${body}`))
      return Number(nonce)
    })
    expect(nonces[1]).toBeGreaterThan(nonces[0])
    expect(nonces[1]).toBeLessThan(Number.MAX_SAFE_INTEGER)
  })

  it('has a number of ours that is whole, short and always the same', () => {
    const { ownId } = bitfinex.account!
    expect(ownId(ID)).toBe(ownId(ID))
    const all = new Set(
      Array.from({ length: 500 }, (_, at) => ownId(`order-${at}`)),
    )
    expect(all.size).toBe(500)
    for (const id of all) {
      expect(id).toMatch(/^[1-9]\d*$/)
      expect(Number(id)).toBeLessThanOrEqual(2 ** 45)
    }
  })

  it('is not sent where Bitfinex would change it', async () => {
    const { account, asked } = start()
    const orders: Array<Order> = [
      // It would cut that to 123450.
      { ...limit, price: '123456' },
      { ...limit, price: '49000.5' },
      { ...limit, size: { coins: '0.000000001' } },
      // It takes no amount of money.
      { ...market, size: { money: '600' } },
      { ...market, side: 'sell', trigger: { kind: 'stop', price: '45000.5' } },
    ]
    for (const order of orders) {
      const result = await account.placeOrder(order)
      expect(result.state).toBe('refused')
    }
    expect(asked()).toEqual([])
    const fine = await account.placeOrder({ ...limit, price: '123450' })
    expect(fine.state).toBe('accepted')
  })

  it('gives a no in the words of Bitfinex', async () => {
    for (const answer of [
      no(10001, 'Invalid order: not enough exchange balance for 0.01 BTCUSD'),
      notice(
        'on-req',
        null,
        'ERROR',
        'Invalid order: not enough exchange balance for 0.01 BTCUSD',
      ),
    ]) {
      const { net, account } = start()
      net.answer('/w/order/submit', answer)
      const result = await account.placeOrder(limit)
      expect(result).toMatchObject({ state: 'refused' })
      expect(JSON.stringify(result)).toContain('not enough exchange balance')
      expect(net.sent).toHaveLength(1)
    }
  })

  it('is signed anew when another request overtook it', async () => {
    const { net, account } = start()
    net.answer(
      '/w/order/submit',
      no(10114, 'nonce: small'),
      notice('on-req', [row()]),
    )
    expect(await account.placeOrder(limit)).toMatchObject({ state: 'accepted' })
    const [first, second] = net.sent.map(({ headers }) => headers['bfx-nonce'])
    expect(Number(second)).toBeGreaterThan(Number(first))
    expect(net.sent[0].body).toBe(net.sent[1].body)
  })

  it('is looked up by our number when the answer got lost', async () => {
    const { net, account, asked } = start()
    net
      .answer('/w/order/submit', () => {
        throw new TypeError('fetch failed')
      })
      .answer('/r/orders/hist', [
        row({ id: 1, cid: 7 }),
        row({ id: 2, status: 'EXECUTED @ 48999.0(0.01)', left: 0 }),
      ])
      .answer('/r/orders', [row({ id: 3, cid: null })])
    const result = await account.placeOrder(limit)
    expect(result).toMatchObject({ state: 'accepted', id: '2' })
    expect(asked().map(([what]) => what)).toContain('r/orders/hist')
  })
})

describe('an account at Bitfinex', () => {
  it('reads its orders and leaves the ones on borrowed money out', async () => {
    const { net, account } = start()
    net.answer('/r/orders', [
      row(),
      row({ id: 2, size: -0.02, type: 'EXCHANGE STOP', price: 45_000 }),
      row({
        id: 3,
        size: -0.02,
        type: 'EXCHANGE STOP LIMIT',
        price: 45_000,
        limit: 44_900,
      }),
      row({ id: 4, type: 'LIMIT' }),
      row({ id: 5, symbol: 'tSHIB:USD', size: 1e8, left: 4e7, price: 3.07e-6 }),
    ])
    const all = await account.openOrders()
    expect(all.map(({ id }) => id).sort()).toEqual([
      '1747566428',
      '2',
      '3',
      '5',
    ])
    const by = new Map(all.map((order) => [order.id, order]))
    expect(by.get('1747566428')).toMatchObject({
      ownId: String(CID),
      market: btc,
      side: 'buy',
      type: 'limit',
      price: '49000',
      size: '0.01',
      filled: '0',
      averagePrice: null,
      state: 'open',
      trigger: null,
      createdAt: AT,
      updatedAt: AT + 5,
    })
    expect(by.get('2')).toMatchObject({
      side: 'sell',
      type: 'market',
      price: null,
      size: '0.02',
      trigger: { kind: 'stop', price: '45000' },
    })
    expect(by.get('3')).toMatchObject({
      type: 'limit',
      price: '44900',
      trigger: { kind: 'stop', price: '45000' },
    })
    expect(by.get('5')).toMatchObject({
      market: shib,
      price: '0.00000307',
      size: '100000000',
      filled: '60000000',
    })
  })

  it('knows how an order ended', async () => {
    const { net, account } = start()
    net.answer('/r/orders/hist', [
      row({
        id: 1,
        left: 0,
        status: 'EXECUTED @ 48999.0(0.01)',
        average: 48_999,
      }),
      row({ id: 2, status: 'CANCELED' }),
      row({
        id: 3,
        left: 0.004,
        status: 'CANCELED was: PARTIALLY FILLED @ 48999.0(0.006)',
        average: 48_999,
      }),
      row({ id: 4, status: 'POSTONLY CANCELED' }),
      row({
        id: 5,
        left: 0.004,
        status:
          'INSUFFICIENT BALANCE (G1) was: PARTIALLY FILLED @ 48999.0(0.006)',
        average: 48_999,
      }),
      row({ id: 6, status: 'INSUFFICIENT BALANCE (U1)' }),
      // It went off, and is another kind of order since.
      row({
        id: 7,
        size: -0.01,
        left: 0,
        type: 'EXCHANGE MARKET',
        before: 'EXCHANGE STOP',
        status: 'EXECUTED @ 44990.0(-0.01)',
        average: 44_990,
      }),
      row({ id: 8, status: 'SOMETHING NEW' }),
    ])
    const all = await account.pastOrders()
    const told = all.map(({ id, state, filled, why }) => [
      id,
      state,
      filled,
      why,
    ])
    expect(told.sort()).toEqual([
      ['1', 'filled', '0.01', null],
      ['2', 'cancelled', '0', null],
      ['3', 'cancelled', '0.006', null],
      [
        '4',
        'refused',
        '0',
        'It would have been filled at once, and it was only to wait',
      ],
      [
        '5',
        'cancelled',
        '0.006',
        'There is not enough in the account for this order',
      ],
      [
        '6',
        'refused',
        '0',
        'There is not enough in the account for this order',
      ],
      ['7', 'filled', '0.01', null],
      ['8', 'refused', '0', 'SOMETHING NEW'],
    ])
  })

  it('cancels, and says when there was nothing to cancel', async () => {
    const { net, account, asked } = start()
    net.answer('/w/order/cancel', notice('oc-req', row()))
    await account.cancelOrder(btc, '1747566428')
    expect(asked()).toEqual([['w/order/cancel', { id: 1747566428 }]])
    net
      .answer('/w/order/cancel', no(10001, 'Order not found.'))
      .answer('/r/orders/hist', [])
      .answer('/r/orders', [])
    expect(await account.cancelOrder(btc, '1')).toMatchObject({
      state: 'refused',
      error: { kind: 'gone' },
    })
  })

  it('counts the money of its exchange wallet and of no other', async () => {
    const { net, account, asked } = start()
    net.answer('/r/wallets', [
      ['exchange', 'UST', 19788.6529257, 0, 19000.5, null, null],
      ['exchange', 'BTC', 0.5, 0, 0.48],
      ['exchange', 'DSH', 0, 0, 0],
      ['margin', 'USD', 100, 0, 100],
      ['funding', 'USD', 100, 0, 100],
    ])
    expect(await account.balances()).toEqual([
      { currency: 'USDT', total: '19788.6529257', available: '19000.5' },
      { currency: 'BTC', total: '0.5', available: '0.48' },
    ])
    expect(asked()).toHaveLength(1)
  })

  it('works out what is free while Bitfinex has not', async () => {
    const { net, account } = start()
    net
      .answer('/r/wallets', [
        ['exchange', 'USD', 1000, 0, null],
        ['exchange', 'BTC', 0.5, 0, null],
      ])
      .answer('/r/orders', [
        row({ size: 0.01, left: 0.005 }),
        row({ id: 2, size: -0.1, type: 'EXCHANGE STOP' }),
        row({ id: 3, size: -0.2, type: 'STOP' }),
      ])
    expect(await account.balances()).toEqual([
      { currency: 'USD', total: '1000', available: '755' },
      { currency: 'BTC', total: '0.5', available: '0.4' },
    ])
  })

  it('names what a key may not do', async () => {
    const all = [
      ['account', 0, 0],
      ['history', 1, 0],
      ['orders', 1, 1],
      ['wallets', 1, 0],
    ]
    const { net, account } = start()
    net.answer('/r/permissions', all)
    expect(await account.check()).toBeNull()
    net.answer('/r/permissions', [...all.slice(0, 2), ['orders', 1, 0]])
    const said = await account.check()
    expect(said).toContain(
      '"Create and cancel orders" and "Get wallet balances',
    )
    expect(said).not.toContain('historical')
  })

  it('knows a paper account from a real one', async () => {
    const rights = [
      ['account', 1, 0],
      ['history', 1, 0],
      ['orders', 1, 1],
      ['wallets', 1, 0],
    ]
    const user = (isPaper: number) => [
      ...Array.from({ length: 21 }, () => null),
      isPaper,
    ]
    for (const paper of [true, false]) {
      const { net, account } = start({ paper })
      net.answer('/r/permissions', rights).answer('/r/info/user', user(1))
      const ofPaper = await account.check()
      net.answer('/r/info/user', user(0))
      const ofReal = await account.check()
      expect(paper ? ofPaper : ofReal).toBeNull()
      expect(paper ? ofReal : ofPaper).toContain(
        paper ? 'from a real Bitfinex account' : 'cannot trade real money',
      )
    }
  })

  it('practises on pairs and money of its own', async () => {
    const { net, account, asked } = start({ paper: true })
    await account.placeOrder({
      ...limit,
      mode: 'paper',
      market: { base: 'BTC', quote: 'USD' },
    })
    expect(asked()[0][1]).toMatchObject({ symbol: 'tTESTBTC:TESTUSD' })
    net
      .answer('/r/wallets', [['exchange', 'TESTUSD', 1000, 0, 1000]])
      .answer('/r/orders', [row({ symbol: 'tTESTBTC:TESTUSD' })])
    expect((await account.balances())[0].currency).toBe('USD')
    expect((await account.openOrders())[0].market).toEqual(practice)
  })

  it('says when it does not know the key', async () => {
    const { net, account } = start()
    net.answer('/r/wallets', no(10100, 'apikey: digest invalid'))
    await expect(account.balances()).rejects.toMatchObject({
      kind: 'key',
      said: 'apikey: digest invalid (10100)',
    })
  })
})

describe('what happens to an account at Bitfinex', () => {
  async function follow() {
    const { net, account } = start()
    net
      .answer('/r/orders', [])
      .answer('/r/wallets', [['exchange', 'USD', 1000, 0, 1000]])
    const heard: Array<AccountOrder> = []
    const states: Array<any> = []
    const money: Array<Array<Balance>> = []
    account.watchOrders(
      (order) => heard.push(order),
      (state) => states.push(state),
    )
    account.watchBalances((all) => money.push(all))
    const sent = () =>
      net.sockets.flatMap((socket) =>
        socket.sent.map((frame) => JSON.parse(frame)),
      )
    await until(() => sent().some(({ event }) => event === 'auth'))
    return { net, account, heard, states, money, sent }
  }
  const letIn = async ({ net, sent }: Awaited<ReturnType<typeof follow>>) => {
    net.socket.says(
      { event: 'info', version: 2, platform: { status: 1 } },
      { event: 'auth', status: 'OK', chanId: 0, userId: 1 },
      [0, 'ps', []],
      [0, 'os', []],
    )
    await until(() => sent().some(({ cid }) => cid === 2))
    net.socket.says({ event: 'pong', cid: 2, ts: AT })
  }

  it('signs in and hears of an order from start to end', async () => {
    const it_ = await follow()
    const { net, heard, states, sent } = it_
    const auth = sent().find(({ event }) => event === 'auth')
    expect(net.socket.url).toBe('wss://api.bitfinex.com/ws/2')
    expect(auth).toEqual({
      event: 'auth',
      apiKey: 'my-key',
      authNonce: auth.authNonce,
      authPayload: `AUTH${auth.authNonce}`,
      authSig: hmac(`AUTH${auth.authNonce}`),
      filter: ['trading'],
    })
    await letIn(it_)
    expect(states.at(-1)).toMatchObject({ is: 'live' })

    const { socket } = net
    const trade = (id: number, amount: number, ...cost: Array<unknown>) => [
      ...[id, 'tBTCUSD', AT, 1747566428, amount, 48_999],
      ...['EXCHANGE LIMIT', 49_000, 1, ...cost, CID],
    ]
    socket.says([0, 'on', row()])
    expect(heard.at(-1)).toMatchObject({ state: 'open', filled: '0' })
    socket.says(
      [0, 'te', trade(1, 0.004, null, null)],
      [
        0,
        'ou',
        row({
          left: 0.006,
          status: 'PARTIALLY FILLED @ 48999.0(0.004)',
          average: 48_999,
        }),
      ],
      [0, 'tu', trade(1, 0.004, -0.2, 'USD')],
      [0, 'te', trade(2, 0.006, null, null)],
      [
        0,
        'oc',
        row({ left: 0, status: 'EXECUTED @ 48999.0(0.006)', average: 48_999 }),
      ],
      [0, 'tu', trade(2, 0.006, -0.3, 'USD')],
    )
    await wait(20)
    expect(heard.at(-1)).toMatchObject({
      id: '1747566428',
      ownId: String(CID),
      state: 'filled',
      filled: '0.01',
      averagePrice: '48999',
      fee: { amount: '0.5', currency: 'USD' },
    })
  })

  it('knows a stop again after it went off', async () => {
    const it_ = await follow()
    await letIn(it_)
    const { net, heard } = it_
    const waits = { size: -0.01, price: 45_000 }
    net.socket.says(
      [0, 'on', row({ ...waits, type: 'EXCHANGE STOP' })],
      [
        0,
        'oc',
        row({
          ...waits,
          left: 0,
          type: 'EXCHANGE MARKET',
          before: 'EXCHANGE STOP',
          status: 'EXECUTED @ 44990.0(-0.01)',
          average: 44_990,
        }),
      ],
    )
    expect(heard.at(-1)).toMatchObject({
      state: 'filled',
      averagePrice: '44990',
      trigger: { kind: 'stop', price: '45000' },
    })
  })

  it('says nothing of what is on borrowed money', async () => {
    const it_ = await follow()
    await letIn(it_)
    const { net, heard } = it_
    net.socket.says([0, 'on', row({ type: 'LIMIT' })], [0, 'hb'])
    await wait(20)
    expect(heard).toEqual([])
  })

  it('does not go on with a key that was not taken', async () => {
    const { net, states } = await follow()
    net.socket.says({
      event: 'auth',
      status: 'FAILED',
      chanId: 0,
      code: 10100,
      msg: 'apikey: digest invalid',
    })
    await until(() => states.at(-1)?.is === 'refused')
    expect(states.at(-1)).toMatchObject({
      is: 'refused',
      error: { kind: 'key', said: 'apikey: digest invalid (10100)' },
    })
  })

  it('tries again when another request had a higher number', async () => {
    const { net, states } = await follow()
    net.socket.says({
      event: 'auth',
      status: 'FAILED',
      code: 10114,
      msg: 'nonce: small',
    })
    await until(() => net.sockets.length > 1)
    expect(net.sockets).toHaveLength(2)
    expect(states.every(({ is }) => is !== 'refused')).toBe(true)
  })
})
