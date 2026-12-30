// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Accounts and orders at MEXC. Its messages are the ones of its manual with the
 * numbers of each case, and the signatures are made here a second time.
 */
import { createHmac } from 'node:crypto'
import { afterEach, describe, expect, it } from 'bun:test'
import { createExchange } from '../core/exchange'
import { signed } from '../exchanges/mexc-shared'
import { mexc } from '../exchanges/mexc'
import { asSent, pack } from './packed'
import { FakeNet, keptList, until } from './pretend'
import type { Exchange } from '../core/exchange'
import type { AccountOrder, Market, Order } from '../types'

const key = { apiKey: 'my-key', secret: 'my-secret' }
const ID = '6d1b345e-2821-40e2-ad83-4ecb18a06876'
const OWN = /^[0-9a-f]{32}$/
const HOST = 'https://api.mexc.com'

const btc: Market = {
  id: 'BTCUSDT',
  kind: 'spot',
  base: 'BTC',
  quote: 'USDT',
  open: true,
  price: { step: '0.01' },
  size: { step: '0.00000001', min: '0.000001', minWorth: '1' },
  contractSize: 1,
  own: { band: 0.2 },
}
/** It takes no market orders on this one, and is strict about prices. */
const strict: Market = {
  ...btc,
  id: 'SOLUSDC',
  base: 'SOL',
  quote: 'USDC',
  own: { band: 0.005, onlyLimit: true },
}
const odd: Market = { ...btc, id: '奶蛙USDT', base: '奶蛙' }

let open: Exchange | null = null
afterEach(() => open?.close())

const no = (code: number, msg: string, status = 400) =>
  new Response(JSON.stringify({ code, msg }), { status })

function start({ paper = false } = {}) {
  const net = new FakeNet().answer('/depth', {
    lastUpdateId: 1,
    bids: [['49999', '1']],
    asks: [['50001', '1']],
  })
  const exchange = createExchange(mexc, {
    network: net.network,
    paper,
    markets: keptList(mexc, [btc, strict, odd], { paper }),
  })
  open = exchange
  /** Without what is in every one of them. */
  const requests = () =>
    net.sent
      .filter(({ url }) => !url.includes('/depth'))
      .map(({ method, url }) => {
        const { pathname, searchParams } = new URL(url)
        for (const name of ['recvWindow', 'timestamp', 'signature']) {
          expect(searchParams.has(name)).toBe(true)
          searchParams.delete(name)
        }
        return [`${method} ${pathname}`, Object.fromEntries(searchParams)]
      })
  return { net, exchange, requests, account: exchange.connect({ key }) }
}

const row = (more: object = {}) => ({
  symbol: 'BTCUSDT',
  orderId: 'C02__443776347957968896088',
  orderListId: -1,
  clientOrderId: ID.replaceAll('-', ''),
  price: '50000.00',
  origQty: '0.0100',
  executedQty: '0',
  cummulativeQuoteQty: '0',
  status: 'NEW',
  timeInForce: null,
  type: 'LIMIT',
  side: 'BUY',
  stopPrice: null,
  time: 1_798_599_000_000,
  updateTime: null,
  isWorking: true,
  ...more,
})
const PLACED = { symbol: 'BTCUSDT', orderId: 'C02__1', orderListId: -1 }

const limit = {
  id: ID,
  mode: 'live',
  market: btc,
  side: 'buy',
  type: 'limit',
  price: '50000',
  size: { coins: '0.01' },
} as const
const { price: _, ...market } = { ...limit, type: 'market' } as const

describe('an order at MEXC', () => {
  const about = {
    symbol: 'BTCUSDT',
    side: 'BUY',
    newClientOrderId: expect.stringMatching(OWN),
  }
  const cases: Array<[name: string, order: Order, sent: object]> = [
    [
      'limit',
      limit,
      { ...about, type: 'LIMIT', quantity: '0.01', price: '50000' },
    ],
    [
      'limit, only as a maker',
      { ...limit, postOnly: true },
      { ...about, type: 'LIMIT_MAKER', quantity: '0.01', price: '50000' },
    ],
    [
      'a purchase at market, for money',
      { ...market, size: { money: '600' } },
      { ...about, type: 'MARKET', quoteOrderQty: '600' },
    ],
    [
      'a sale at market',
      { ...market, side: 'sell' },
      { ...about, side: 'SELL', type: 'MARKET', quantity: '0.01' },
    ],
    [
      'a purchase at market of so many coins, with the worst price it may have',
      market,
      {
        ...about,
        type: 'IMMEDIATE_OR_CANCEL',
        quantity: '0.01',
        price: '52500',
      },
    ],
    [
      'a sale on a pair without market orders, no further than it takes',
      { ...market, market: strict, side: 'sell' },
      {
        ...about,
        symbol: 'SOLUSDC',
        side: 'SELL',
        type: 'IMMEDIATE_OR_CANCEL',
        quantity: '0.01',
        price: '49800',
      },
    ],
  ]

  for (const [name, order, sent] of cases) {
    it(name, async () => {
      const { net, requests, account } = start()
      net.answer('POST', PLACED)
      expect(await account.placeOrder(order)).toMatchObject({
        state: 'accepted',
        id: 'C02__1',
      })
      expect(requests()).toEqual([['POST /api/v3/order', sent]] as never)
    })
  }

  it('is not for money on a pair without market orders', async () => {
    const { net, account } = start()
    const order = { ...market, market: strict, size: { money: '600' } }
    expect(await account.placeOrder(order)).toMatchObject({ state: 'refused' })
    expect(net.sent.filter(({ method }) => method === 'POST')).toEqual([])
  })

  it('never waits for a trigger', async () => {
    const { net, account } = start()
    const trigger = { kind: 'stop', price: '45000' } as const
    for (const order of [
      { ...market, side: 'sell', trigger },
      { ...limit, side: 'sell', trigger },
    ] as const) {
      expect(await account.placeOrder(order)).toMatchObject({
        state: 'refused',
        error: { message: 'MEXC takes no stop or target' },
      })
    }
    expect(net.sent).toEqual([])
  })

  it('on paper is looked over and never placed', async () => {
    const { net, requests, account } = start({ paper: true })
    net.answer('POST', {})
    const paper = { ...limit, mode: 'paper' } as const
    expect(await account.placeOrder(paper)).toEqual({ state: 'checked' })
    expect(requests().map(([what]) => what)).toEqual([
      'POST /api/v3/order/test',
    ])
    net.answer('POST', no(30004, 'Insufficient position'))
    expect(await account.placeOrder(paper)).toMatchObject({
      state: 'refused',
      error: { said: 'Insufficient position' },
    })
  })

  it('is signed the way its manual says, and carries no mark', async () => {
    // The example in the manual.
    const { to } = signed(
      {
        to: '/api/v3/order?symbol=BTCUSDT&side=BUY&type=LIMIT&quantity=1&price=11',
      },
      {
        apiKey: 'mx0aBYs33eIilxBWC5',
        secret: '45d0b3c26f2644f19bfb98b07741b2f5',
      },
      1_644_489_390_087,
    )
    expect(to).toEndWith(
      '&timestamp=1644489390087&signature=fd3e4e8543c5188531eb7279d68ae7d26a573d0fc5ab0d18eb692451654d837a',
    )

    const { net, account } = start()
    net.answer('POST', PLACED).answer('DELETE', row()).answer('GET', [])
    await account.placeOrder({ ...limit, market: odd })
    await account.cancelOrder(odd, '1')
    await account.openOrders()
    expect(net.sent).toHaveLength(3)
    for (const { url, body, headers } of net.sent) {
      const [said, signature] = new URL(url).search
        .slice(1)
        .split('&signature=')
      expect(signature).toBe(
        createHmac('sha256', key.secret).update(said).digest('hex'),
      )
      expect(body).toBe('')
      expect(headers).toEqual({
        'X-MEXC-APIKEY': 'my-key',
        'Content-Type': 'application/json',
      })
    }
    expect(net.asked[1]).toStartWith(
      `${HOST}/api/v3/order?symbol=%E5%A5%B6%E8%9B%99USDT&orderId=1&`,
    )
  })

  it('that got lost is looked for by our id', async () => {
    const { net, requests, account } = start()
    net
      .answer('POST', () => {
        throw new TypeError('cut off')
      })
      .answer('GET', row({ orderId: 'C02__2' }))
    expect(await account.placeOrder(limit)).toMatchObject({
      state: 'accepted',
      id: 'C02__2',
    })
    const [[, sent], [what, asked]] = requests() as Array<[string, any]>
    expect(what).toBe('GET /api/v3/order')
    expect(asked).toEqual({
      symbol: 'BTCUSDT',
      origClientOrderId: sent.newClientOrderId,
    })
  }, 20_000)

  const refusals: Array<[name: string, answer: Response, expected: object]> = [
    [
      'a key that is wrong',
      no(10072, 'Api key info invalid'),
      { kind: 'key', said: 'Api key info invalid (10072)' },
    ],
    [
      'a key that may not do this',
      no(700007, 'No permission to access the endpoint.'),
      { kind: 'key' },
    ],
    [
      'an address that the key is not for',
      no(700006, 'IP [203.0.113.7] not in the ip white list'),
      {
        kind: 'key',
        said: 'IP [203.0.113.7] not in the ip white list (700006)',
      },
    ],
    [
      'a clock that is off',
      no(700003, 'Timestamp for this request is outside of the recvWindow.'),
      { kind: 'refused', said: expect.stringContaining('clock') },
    ],
    [
      'too little money',
      no(30004, 'Insufficient position'),
      { kind: 'refused', said: 'Insufficient position' },
    ],
    ['a pair it has not', no(-1121, 'Invalid symbol.'), { kind: 'unlisted' }],
  ]
  for (const [name, answer, error] of refusals) {
    it(`says no to ${name}`, async () => {
      const { net, account } = start()
      net.answer('POST', answer)
      expect(await account.placeOrder(limit)).toMatchObject({
        state: 'refused',
        error,
      })
    })
  }
})

describe('an account at MEXC', () => {
  it('lists what is open on every market', async () => {
    const { net, requests, account } = start()
    net.answer('/openOrders', [
      row(),
      row({
        orderId: '2',
        clientOrderId: '',
        type: 'STOP_MARKET_ORDER',
        side: 'SELL',
        price: '0',
        stopPrice: '45000.0',
      }),
      // For money, and it has bought nothing yet.
      row({ orderId: '3', type: 'MARKET', origQty: '0', price: '0' }),
    ])
    expect(await account.openOrders()).toMatchObject([
      {
        id: 'C02__443776347957968896088',
        ownId: ID.replaceAll('-', ''),
        side: 'buy',
        type: 'limit',
        price: '50000',
        trigger: null,
        size: '0.01',
        filled: '0',
        averagePrice: null,
        state: 'open',
        createdAt: 1_798_599_000_000,
        updatedAt: 1_798_599_000_000,
      },
      {
        id: '2',
        ownId: null,
        side: 'sell',
        type: 'market',
        price: null,
        trigger: { kind: 'stop', price: '45000' },
      },
      { id: '3', type: 'market', price: null },
    ])
    expect(requests()).toEqual([['GET /api/v3/openOrders', {}]])
  })

  const ends: Array<[name: string, raw: object, expected: object]> = [
    [
      'that filled in parts',
      { status: 'FILLED', executedQty: '0.01', cummulativeQuoteQty: '499.005' },
      { state: 'filled', filled: '0.01', averagePrice: '49900.5' },
    ],
    [
      'that was taken back half way',
      {
        status: 'PARTIALLY_CANCELED',
        executedQty: '0.004',
        cummulativeQuoteQty: '200',
      },
      { state: 'cancelled', size: '0.01', filled: '0.004' },
    ],
    [
      'for money, with a crumb of it left',
      {
        type: 'MARKET',
        status: 'PARTIALLY_CANCELED',
        origQty: '0',
        executedQty: '0.012',
        cummulativeQuoteQty: '599.9976',
      },
      { state: 'filled', size: '0.012', averagePrice: '49999.8', price: null },
    ],
    [
      'for coins at market, which went as another kind',
      {
        type: 'IMMEDIATE_OR_CANCEL',
        status: 'FILLED',
        executedQty: '0.01',
        cummulativeQuoteQty: '500',
      },
      { state: 'filled', type: 'market', price: null, averagePrice: '50000' },
    ],
    [
      'with the other names its manual has',
      {
        origQty: undefined,
        Qty: '0.01',
        cummulativeQuoteQty: undefined,
        cumulativeQuoteQty: '500',
        executedQty: '0.01',
        status: 'FILLED',
      },
      { state: 'filled', size: '0.01', averagePrice: '50000' },
    ],
  ]
  for (const [name, raw, expected] of ends) {
    it(`tells of an order ${name}`, async () => {
      const { net, account } = start()
      net.answer('GET', row(raw))
      expect(await account.order(btc, { id: '7' })).toMatchObject(expected)
    })
  }

  it('cancels one, also when it was gone already', async () => {
    const { net, requests, account } = start()
    net.answer('DELETE', row({ status: 'CANCELED' }))
    expect(await account.cancelOrder(btc, '7')).toMatchObject({
      state: 'cancelled',
    })
    expect(requests()).toEqual([
      ['DELETE /api/v3/order', { symbol: 'BTCUSDT', orderId: '7' }],
    ])
    net
      .answer('DELETE', no(-2011, 'Unknown order sent.'))
      .answer('GET', row({ status: 'FILLED', executedQty: '0.01' }))
    expect(await account.cancelOrder(btc, '7')).not.toMatchObject({
      state: 'cancelled',
    })
  })

  it('shows its money, and none that is not there', async () => {
    const { net, account } = start()
    net.answer('/account', {
      canTrade: true,
      balances: [
        { asset: 'USDT', free: '968.80', locked: '31.2', available: '968.80' },
        { asset: 'MX', free: '0', locked: '0' },
        // GMT everywhere else, and in its list of pairs here.
        { asset: 'STEPN', free: '5', locked: '0' },
      ],
    })
    expect(await account.balances()).toMatchObject([
      { currency: 'USDT', total: '1000', available: '968.8' },
      { currency: 'GMT', total: '5' },
    ])
  })

  it('says of a key whether it may trade', async () => {
    const { net, requests, account } = start()
    const may = (permissions: string) =>
      net.answer('/apiKeyInfo', { status: 'VALID', permissions })
    may('SPOT_ACCOUNT_READ,SPOT_DEAL_READ,SPOT_DEAL_WRITE')
    expect(await account.check()).toBeNull()
    expect(requests()).toEqual([
      ['GET /api/v3/apiKeyInfo', { accessKey: 'my-key' }],
    ])
    may('SPOT_ACCOUNT_READ,SPOT_DEAL_READ')
    expect(await account.check()).toContain('may not place orders')
  })
})

describe('what an account hears', () => {
  const ORDERS = 'spot@private.orders.v3.api.pb'
  const DEALS = 'spot@private.deals.v3.api.pb'

  async function listen() {
    const { net, account, requests } = start()
    net
      .answer('POST', { listenKey: 'one' })
      .answer('/openOrders', [])
      .answer('/account', { balances: [] })
    const heard: Array<AccountOrder> = []
    const states: Array<string> = []
    account.watchOrders(
      (order) => heard.push(order),
      ({ is }) => states.push(is),
    )
    await until(() => net.sockets.length > 0 && net.socket.sent.length > 0)
    const { socket } = net
    const join = () =>
      socket.says({ id: 0, code: 0, msg: `${ORDERS},${DEALS}` })
    const say = (channel: string, field: number, news: Uint8Array) =>
      socket.says(
        asSent(
          pack(
            [1, channel],
            [3, 'BTCUSDT'],
            [6, 1_798_599_001_000],
            [field, news],
          ),
        ),
      )
    return { net, socket, heard, states, requests, join, say }
  }
  const order = (
    ...more: Array<[field: number, value: string | number]>
  ): Uint8Array =>
    pack(
      [1, 'C02__7'],
      [2, 'ours'],
      [3, '50000'],
      [4, '0.01000000'],
      [7, 1],
      [8, 1],
      [16, 1_798_599_000_000],
      ...more,
    )

  it('is asked for at an address it is given', async () => {
    const { socket, states, requests, join } = await listen()
    expect(requests()[0]).toEqual(['POST /api/v3/userDataStream', {}])
    expect(socket.url).toBe('wss://wbs-api.mexc.com/ws?listenKey=one')
    expect(JSON.parse(socket.sent[0])).toEqual({
      method: 'SUBSCRIPTION',
      params: [ORDERS, DEALS],
    })
    expect(states).not.toContain('live')
    join()
    expect(states.at(-1)).toBe('live')
  })

  it('goes on at the same address after a break', async () => {
    const { net, socket, join } = await listen()
    join()
    net.answer('PUT', { listenKey: 'one' })
    socket.drops()
    await until(() => net.sockets.length > 1, 5_000)
    expect(net.socket.url).toBe(socket.url)
    const about = net.sent.filter(({ url }) => url.includes('userDataStream'))
    expect(about.map(({ method }) => method)).toEqual(['POST', 'PUT'])
    expect(about[1].url).toContain('listenKey=one')
  }, 10_000)

  it('tells of an order from its first word to its last', async () => {
    const { heard, join, say } = await listen()
    join()
    say(ORDERS, 304, order([15, 1]))
    say(ORDERS, 304, order([15, 3], [13, '0.004'], [6, '50000']))
    say(
      DEALS,
      306,
      pack(
        [1, '49998.5'],
        [2, '0.01'],
        [4, 1],
        [7, 'trade-1'],
        [8, 'ours'],
        [9, 'C02__7'],
        [10, '0.00001'],
        [11, 'BTC'],
        [12, 1_798_599_001_000],
      ),
    )
    say(ORDERS, 304, order([15, 2], [13, '0.01'], [6, '49998.5']))
    expect(heard.map(({ id }) => id)).toContain('C02__7')
    expect(heard[0]).toMatchObject({
      ownId: 'ours',
      type: 'limit',
      side: 'buy',
      price: '50000',
      size: '0.01',
      filled: '0',
      state: 'open',
      createdAt: 1_798_599_000_000,
    })
    expect(heard.at(-1)).toMatchObject({
      state: 'filled',
      filled: '0.01',
      averagePrice: '49998.5',
      fee: { amount: '0.00001', currency: 'BTC' },
    })
  })

  it('knows an order that has one number only', async () => {
    const { heard, join, say } = await listen()
    join()
    // As in the example of its manual.
    say(
      ORDERS,
      304,
      pack(
        [2, 'C02__583905164440776704043'],
        [3, '0'],
        [7, 5],
        [8, 1],
        [13, '0.0002'],
        [6, '49999'],
        [15, 5],
      ),
    )
    expect(heard).toMatchObject([
      {
        id: 'C02__583905164440776704043',
        ownId: null,
        type: 'market',
        price: null,
        size: '0.0002',
        state: 'filled',
      },
    ])
  })

  it('knows one that waits, placed on its site', async () => {
    const { heard, join, say } = await listen()
    join()
    say(
      ORDERS,
      304,
      pack([1, '8'], [4, '1'], [7, 100], [8, 2], [15, 1], [19, '45000.0']),
    )
    expect(heard).toMatchObject([
      {
        side: 'sell',
        type: 'market',
        trigger: { kind: 'stop', price: '45000' },
        state: 'open',
      },
    ])
  })
})
