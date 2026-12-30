// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Accounts and orders at Bitget, for its two kinds of account. Its messages are
 * the ones of its manual with the numbers of each case, and the signatures are
 * made here a second time.
 */
import { createHmac } from 'node:crypto'
import { afterEach, describe, expect, it } from 'bun:test'
import { createExchange } from '../core/exchange'
import { bitget } from '../exchanges/bitget'
import { FakeNet, keptList, until } from './pretend'
import type { Exchange } from '../core/exchange'
import type { AccountOrder, Market, Order } from '../types'

const key = { apiKey: 'my-key', secret: 'my-secret', passphrase: 'my-words' }
const ID = '6d1b345e-2821-40e2-ad83-4ecb18a06876'
/** What it has room for. */
const SHORT = ID.slice(0, 32)
const API = 'https://api.bitget.com'
const SPOT = '/api/v2/spot'
const V3 = '/api/v3/trade'
const AT = 1_798_605_000_000

const btc: Market = {
  id: 'BTCUSDT',
  kind: 'spot',
  base: 'BTC',
  quote: 'USDT',
  open: true,
  price: { step: '0.01' },
  size: { step: '0.000001', minWorth: '1' },
  contractSize: 1,
  own: { band: 0.02 },
}

let open: Exchange | null = null
afterEach(() => open?.close())

const ok = (data: unknown) => ({ code: '00000', msg: 'success', data })
const no = (code: string, msg = 'No') =>
  new Response(JSON.stringify({ code, msg, data: null }), { status: 400 })
const NOT_THERE = () => no('43001', 'The order does not exist')
const cutOff = () => {
  throw new TypeError('cut off')
}

function start({ paper = false, unified = false, isWebPage = false } = {}) {
  const net = new FakeNet()
    .answer(
      '/account/settings',
      unified
        ? ok({ accountMode: 'unified' })
        : no('25245', 'The account is not the unified account mode'),
    )
    .answer('/v3/account/info', ok({ permType: 'read_and_write' }))
    .answer('/v3/market/orderbook', ok({ ...around('50000'), ts: String(AT) }))
  const exchange = createExchange(bitget, {
    network: { ...net.network, isWebPage },
    paper,
    markets: keptList(bitget, [btc], { paper }),
  })
  open = exchange
  /** All but which kind of account it is. */
  const requests = () =>
    net.sent
      .filter(({ url }) => !/v3\/account\/(settings|info)$/.test(url))
      .map(({ method, url, body }) => [
        `${method} ${url.replace(API, '')}`,
        body ? JSON.parse(body) : null,
      ])
  return { net, exchange, requests, account: exchange.connect({ key }) }
}
const around = (price: string) => ({
  a: [[String(Number(price) + 1), '1']],
  b: [[String(Number(price) - 1), '1']],
})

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

/** What is asked of either kind of account, in the words of both. */
type Case = [name: string, order: Order, classic: object, unified: object]

const about = { symbol: 'BTCUSDT', side: 'buy' }
const classicly = { ...about, size: '0.01', clientOid: SHORT }
const unitedly = { ...about, category: 'SPOT', qty: '0.01', clientOid: SHORT }

describe('an order at Bitget', () => {
  const cases: Array<Case> = [
    [
      'limit',
      limit,
      { ...classicly, orderType: 'limit', price: '49000', force: 'gtc' },
      { ...unitedly, orderType: 'limit', price: '49000', timeInForce: 'gtc' },
    ],
    [
      'limit, only as a maker',
      { ...limit, postOnly: true },
      { ...classicly, orderType: 'limit', price: '49000', force: 'post_only' },
      {
        ...unitedly,
        orderType: 'limit',
        price: '49000',
        timeInForce: 'post_only',
      },
    ],
    [
      'a purchase at market, for money',
      { ...market, size: { money: '600' } },
      { ...classicly, size: '600', orderType: 'market', force: 'gtc' },
      { ...unitedly, qty: '600', orderType: 'market' },
    ],
    [
      'a purchase at market of so many coins, with the worst price it may have',
      { ...market, worstPrice: '50500' },
      { ...classicly, orderType: 'limit', price: '50500', force: 'ioc' },
      { ...unitedly, orderType: 'limit', price: '50500', timeInForce: 'ioc' },
    ],
    [
      'a sale at market',
      { ...market, side: 'sell' },
      { ...classicly, side: 'sell', orderType: 'market', force: 'gtc' },
      { ...unitedly, side: 'sell', orderType: 'market' },
    ],
  ]

  for (const [name, order, classic, together] of cases) {
    it(name, async () => {
      for (const unified of [false, true]) {
        const { net, requests, account } = start({ unified })
        net.answer('POST', ok({ orderId: '121211', clientOid: SHORT }))
        expect(await account.placeOrder(order)).toMatchObject({
          state: 'accepted',
          id: '121211',
        })
        expect(requests()).toEqual([
          unified
            ? [`POST ${V3}/place-order`, together]
            : [`POST ${SPOT}/trade/place-order`, classic],
        ])
      }
    })
  }

  it('for coins at market takes its worst price from the book, within its band', async () => {
    const { net, requests, account } = start()
    net.answer('POST', ok({ orderId: '121211' }))
    await account.placeOrder(market)
    // 2% is as far as it goes for bitcoin, and 1.6% is what we use of it.
    expect(requests().at(-1)?.[1]).toMatchObject({
      orderType: 'limit',
      price: '50800',
      force: 'ioc',
    })
  })

  it('is signed the way its manual says, and carries no mark', async () => {
    for (const unified of [false, true]) {
      const { net, account } = start({ unified })
      net
        .answer('POST', ok({ orderId: '1' }))
        .answer('/history-orders', ok(unified ? { list: [] } : []))
        .answer('/history-', ok({ list: [], orderList: [] }))
      await account.placeOrder(limit)
      await account.pastOrders()
      expect(net.sent.length).toBeGreaterThan(3)
      for (const { method, url, body, headers } of net.sent) {
        const { pathname, search } = new URL(url)
        const {
          'ACCESS-KEY': apiKey,
          'ACCESS-SIGN': seal,
          'ACCESS-TIMESTAMP': at,
          'ACCESS-PASSPHRASE': words,
          ...rest
        } = headers
        expect([apiKey, words]).toEqual(['my-key', 'my-words'])
        expect(Math.abs(Number(at) - Date.now())).toBeLessThan(5_000)
        expect(seal).toBe(
          createHmac('sha256', key.secret)
            .update(`${at}${method}${pathname}${search}${body}`)
            .digest('base64'),
        )
        // `X-CHANNEL-API-CODE` would be the mark of a broker.
        expect(rest).toEqual({
          'Content-Type': 'application/json',
          locale: 'en-US',
        })
      }
    }
  })

  it('on paper is one of its demo, and is a real order there', async () => {
    const { net, account } = start({ paper: true })
    net.answer('POST', ok({ orderId: '1' }))
    expect(await account.placeOrder({ ...limit, mode: 'paper' })).toMatchObject(
      { state: 'accepted' },
    )
    const { url, headers } = net.sent[net.sent.length - 1]
    expect(url).toBe(`${API}${SPOT}/trade/place-order`)
    expect(headers.paptrading).toBe('1')
    // And everything that was asked before it.
    expect(net.sent.every((each) => each.headers.paptrading === '1')).toBe(true)
  })

  it('that got lost is looked for by our id, in every place there is', async () => {
    const { net, requests, account } = start()
    net
      .answer('POST', cutOff)
      .answer('/orderInfo', ok([]))
      .answer('/current-plan-order', ok({ orderList: [] }))
      .answer('/history-plan-order', ok({ orderList: [] }))
    // It is in none of them, so it never arrived.
    expect(await account.placeOrder(limit)).toMatchObject({ state: 'refused' })
    const list = `symbol=BTCUSDT&limit=100`
    expect(
      requests()
        .slice(1, 4)
        .map(([what]) => what),
    ).toEqual([
      `GET ${SPOT}/trade/orderInfo?clientOid=${SHORT}`,
      `GET ${SPOT}/trade/current-plan-order?${list}`,
      `GET ${SPOT}/trade/history-plan-order?${list}`,
    ])
    net.answer('/orderInfo', ok([row()]))
    expect(await account.placeOrder(limit)).toMatchObject({
      state: 'accepted',
      id: '121211',
    })
  }, 30_000)

  it('is refused in its own words', async () => {
    const { net, account } = start()
    net.answer('POST', no('43012', 'Insufficient balance'))
    expect(await account.placeOrder(limit)).toMatchObject({
      state: 'refused',
      error: { said: 'Insufficient balance' },
    })
  })

  it('is asked for by an app and never by a web page', async () => {
    const { net, account } = start({ isWebPage: true })
    expect(await account.placeOrder(limit)).toMatchObject({
      state: 'refused',
      error: { kind: 'needs-app' },
    })
    expect(net.sent).toEqual([])
  })
})

/** An order the way `orderInfo` tells it. */
const row = (more: object = {}) => ({
  userId: '1',
  symbol: 'BTCUSDT',
  orderId: '121211',
  clientOid: SHORT,
  price: '49000.0000000000000000',
  size: '0.0100000000000000',
  orderType: 'limit',
  side: 'buy',
  status: 'live',
  priceAvg: '0',
  baseVolume: '0.0000000000000000',
  quoteVolume: '0.0000000000000000',
  feeDetail: '',
  quoteCoin: 'USDT',
  baseCoin: 'BTC',
  cancelReason: '',
  cTime: String(AT),
  uTime: String(AT + 1),
  ...more,
})
/** The same in the list of what is open, which has other names for prices. */
const openRow = (more: object = {}) => {
  const { price, priceAvg, ...rest } = row()
  return {
    ...rest,
    symbol: 'btcusdt',
    priceAvg: price,
    basePrice: priceAvg,
    force: 'gtc',
    ...more,
  }
}
const planRow = (more: object = {}) => ({
  orderId: '777',
  clientOid: SHORT,
  symbol: 'BTCUSDT',
  size: '0.01',
  executePrice: '0',
  triggerPrice: '45000',
  status: 'live',
  orderType: 'market',
  side: 'sell',
  planType: 'amount',
  triggerType: 'fill_price',
  cTime: String(AT),
  uTime: String(AT),
  ...more,
})
/** An order of a unified account. */
const orderRow = (more: object = {}) => ({
  orderId: '121211',
  clientOid: SHORT,
  category: 'SPOT',
  symbol: 'BTCUSDT',
  orderType: 'limit',
  side: 'buy',
  price: '49000',
  qty: '0.01',
  cumExecQty: '0',
  avgPrice: '0',
  timeInForce: 'gtc',
  orderStatus: 'live',
  feeDetail: null,
  cancelReason: '',
  createdTime: String(AT),
  updatedTime: String(AT + 1),
  ...more,
})
const strategyRow = (more: object = {}) => ({
  orderId: '777',
  clientOid: SHORT,
  category: 'SPOT',
  symbol: 'BTCUSDT',
  qty: '0.01',
  side: 'sell',
  type: 'tpsl',
  status: 'pending',
  takeProfit: '',
  stopLoss: '45000',
  tpOrderType: 'market',
  slOrderType: 'market',
  tpLimitPrice: '',
  slLimitPrice: '',
  createdTime: String(AT),
  updatedTime: String(AT),
  ...more,
})
const lastPrice = (price: string) =>
  ok([{ symbol: 'BTCUSDT', lastPrice: price }])

describe('a stop at Bitget', () => {
  const plan = { ...classicly, triggerType: 'fill_price', planType: 'amount' }
  const exit = { ...unitedly, type: 'tpsl', tpslMode: 'partial' }
  const cases: Array<Case> = [
    [
      'that sells at market',
      { ...market, side: 'sell', trigger: stop },
      { ...plan, side: 'sell', triggerPrice: '45000', orderType: 'market' },
      {
        ...exit,
        side: 'sell',
        stopLoss: '45000',
        slTriggerBy: 'market',
        slOrderType: 'market',
      },
    ],
    [
      'and a target with a price',
      { ...limit, side: 'sell', price: '59000', trigger: target },
      {
        ...plan,
        side: 'sell',
        triggerPrice: '60000',
        orderType: 'limit',
        executePrice: '59000',
      },
      {
        ...exit,
        side: 'sell',
        takeProfit: '60000',
        tpTriggerBy: 'market',
        tpOrderType: 'limit',
        tpLimitPrice: '59000',
      },
    ],
    [
      'that buys once the price has risen',
      { ...limit, price: '60500', trigger: { ...stop, price: '60000' } },
      {
        ...plan,
        triggerPrice: '60000',
        orderType: 'limit',
        executePrice: '60500',
      },
      {
        ...exit,
        stopLoss: '60000',
        slTriggerBy: 'market',
        slOrderType: 'limit',
        slLimitPrice: '60500',
      },
    ],
  ]
  for (const [name, order, classic, together] of cases) {
    it(name, async () => {
      for (const unified of [false, true]) {
        const { net, requests, account } = start({ unified })
        net.answer('POST', ok({ orderId: '777', clientOid: SHORT }))
        expect(await account.placeOrder(order)).toMatchObject({
          state: 'accepted',
          id: '777',
        })
        expect(requests().at(-1)).toEqual(
          unified
            ? [`POST ${V3}/place-strategy-order`, together]
            : [`POST ${SPOT}/trade/place-plan-order`, classic],
        )
      }
    })
  }

  it('whose price was passed already is never sent to a classic account', async () => {
    const { net, account } = start()
    const order = { ...market, side: 'sell', trigger: stop } as const
    net
      .answer('POST', ok({ orderId: '777' }))
      .answer(
        '/v3/market/orderbook',
        ok({ ...around('44900'), ts: String(AT) }),
      )
    // Below its price it would wait for the way up, and sell at a target.
    expect(await account.placeOrder(order)).toMatchObject({
      state: 'refused',
      error: {
        message: 'The price of BTCUSDT is 44900 and past 45000 already',
      },
    })
    expect(net.sent.filter(({ method }) => method === 'POST')).toEqual([])
  })

  it('that got lost is found among those that wait', async () => {
    const { net, account } = start()
    net
      .answer('POST', cutOff)
      .answer('/orderInfo', ok([]))
      .answer('/current-plan-order', ok({ orderList: [planRow()] }))
      .answer('/tickers', lastPrice('50000'))
    const order = { ...market, side: 'sell', trigger: stop } as const
    expect(await account.placeOrder(order)).toMatchObject({
      state: 'accepted',
      id: '777',
    })
  }, 20_000)
})

const ends: Array<
  [name: string, classic: object, unified: object, expected: object]
> = [
  [
    'that filled',
    {
      status: 'filled',
      baseVolume: '0.0100',
      priceAvg: '48999.50',
      feeDetail: JSON.stringify({
        newFees: { c: 0, d: 0, deduction: false, r: -0.00001, t: -0.00001 },
      }),
    },
    {
      orderStatus: 'filled',
      cumExecQty: '0.01',
      avgPrice: '48999.50',
      feeDetail: [{ feeCoin: 'BTC', fee: '0.00001' }],
    },
    {
      state: 'filled',
      type: 'limit',
      price: '49000',
      size: '0.01',
      filled: '0.01',
      averagePrice: '48999.5',
      fee: { amount: '0.00001', currency: 'BTC' },
      createdAt: AT,
      updatedAt: AT + 1,
    },
  ],
  [
    'that cost BGB',
    {
      status: 'filled',
      baseVolume: '0.01',
      priceAvg: '49000',
      feeDetail: JSON.stringify({
        BGB: { deduction: true, feeCoinCode: 'BGB', totalFee: -0.0041 },
        newFees: { c: 0, d: -0.0041, deduction: true, r: 0, t: -0.0041 },
      }),
    },
    {
      orderStatus: 'filled',
      cumExecQty: '0.01',
      avgPrice: '49000',
      feeDetail: [{ feeCoin: 'BGB', fee: '0.0041' }],
    },
    { state: 'filled', fee: { amount: '0.0041', currency: 'BGB' } },
  ],
  [
    'that was taken back half way',
    { status: 'cancelled', baseVolume: '0.006', priceAvg: '49000' },
    { orderStatus: 'cancelled', cumExecQty: '0.006', avgPrice: '49000' },
    { state: 'cancelled', filled: '0.006', size: '0.01' },
  ],
  [
    'for money, with a crumb of it left',
    {
      status: 'cancelled',
      orderType: 'market',
      price: '0',
      size: '600.0000',
      baseVolume: '0.012',
      priceAvg: '49999.8',
    },
    {
      orderStatus: 'cancelled',
      orderType: 'market',
      price: '0',
      qty: '0',
      cumExecQty: '0.012',
      avgPrice: '49999.8',
    },
    {
      state: 'filled',
      type: 'market',
      price: null,
      size: '0.012',
      filled: '0.012',
      averagePrice: '49999.8',
    },
  ],
]

describe('an account at Bitget', () => {
  for (const [name, classic, together, expected] of ends) {
    it(`tells of an order ${name}`, async () => {
      for (const unified of [false, true]) {
        const { net, account } = start({ unified })
        net
          .answer('/orderInfo?orderId=121211', ok([row(classic)]))
          .answer('/order-info?orderId=121211', ok(orderRow(together)))
        const found = await account.order(btc, { id: '121211' })
        expect(found).toMatchObject({ id: '121211', ownId: SHORT, ...expected })
      }
    })
  }

  it('lists what is open, and tells a stop from a target by the price', async () => {
    const { net, account, requests } = start()
    net
      .answer(
        '/current-plan-order?limit=100',
        ok({
          orderList: [
            planRow(),
            planRow({ orderId: '778', triggerPrice: '60000' }),
            planRow({ orderId: '779', triggerPrice: '51000', side: 'buy' }),
            planRow({ orderId: '780', symbol: 'GONEUSDT' }),
          ],
        }),
      )
      .answer('symbol=BTCUSDT', lastPrice('50000'))
      .answer('symbol=GONEUSDT', no('40034', 'Parameter does not exist'))
      .answer(
        '/unfilled-orders?limit=100&idLessThan=100',
        ok([
          openRow({ orderId: '99', basePrice: '48999', baseVolume: '0.002' }),
        ]),
      )
      .answer(
        '/unfilled-orders?limit=100',
        ok(
          Array.from({ length: 100 }, (__, i) =>
            openRow({ orderId: String(199 - i) }),
          ),
        ),
      )
    const all = await account.openOrders()
    const find = (id: string) => all.find((each) => each.id === id)
    expect(all).toHaveLength(104)
    expect(find('199')).toMatchObject({
      market: btc,
      price: '49000',
      averagePrice: null,
      state: 'open',
    })
    expect(find('99')).toMatchObject({
      price: '49000',
      averagePrice: '48999',
      filled: '0.002',
    })
    expect(find('777')).toMatchObject({ trigger: stop, type: 'market' })
    expect(find('778')).toMatchObject({ trigger: target })
    expect(find('779')).toMatchObject({
      side: 'buy',
      trigger: { kind: 'stop', price: '51000' },
    })
    expect(requests()).toHaveLength(5)
  })

  it('lists what is open on a unified one', async () => {
    const { net, account } = start({ unified: true })
    net
      .answer('/unfilled-orders', ok({ list: [orderRow()], cursor: '1' }))
      .answer(
        '/unfilled-strategy-orders?category=SPOT&type=tpsl',
        ok([
          strategyRow(),
          strategyRow({
            orderId: '778',
            stopLoss: '45000',
            takeProfit: '60000',
            slOrderType: 'limit',
            slLimitPrice: '44900',
          }),
        ]),
      )
    expect(await account.openOrders()).toMatchObject([
      { id: '121211', type: 'limit', state: 'open' },
      { id: '777', type: 'market', trigger: stop, state: 'open' },
      {
        id: '778',
        type: 'limit',
        price: '44900',
        trigger: stop,
        otherTrigger: target,
      },
    ])
  })

  it('follows a stop to what it became, and says why one is gone', async () => {
    for (const unified of [false, true]) {
      const { net, account } = start({ unified })
      const went = (status: string) =>
        unified
          ? ok({ list: [strategyRow({ status, side: undefined })] })
          : ok({ orderList: [planRow({ status })] })
      const filled = { side: 'sell', orderType: 'market', price: '0' }
      net
        .answer('/orderInfo?orderId=777', ok([]))
        .answer('/order-info?orderId=777', no('25204', 'Order does not exist'))
        .answer('/current-plan-order', ok({ orderList: [] }))
        .answer('/unfilled-strategy-orders', ok([]))
        .answer('/history-', went('executed'))
        .answer(
          '/plan-sub-order?planOrderId=777',
          ok([{ orderId: '888', type: 'market', status: 'success' }]),
        )
        .answer(
          '/strategy-sub-orders?orderId=777',
          ok({ list: [{ subOrderId: '888' }] }),
        )
        .answer(
          '/orderInfo?orderId=888',
          ok([
            row({
              ...filled,
              orderId: '888',
              clientOid: 'other',
              status: 'filled',
              baseVolume: '0.01',
              priceAvg: '44990',
            }),
          ]),
        )
        .answer(
          '/order-info?orderId=888',
          ok(
            orderRow({
              ...filled,
              orderId: '888',
              clientOid: 'other',
              orderStatus: 'filled',
              cumExecQty: '0.01',
              avgPrice: '44990',
            }),
          ),
        )
      expect(await account.order(btc, { id: '777' })).toMatchObject({
        id: '777',
        ownId: SHORT,
        side: 'sell',
        state: 'filled',
        filled: '0.01',
        averagePrice: '44990',
      })
      net.answer('/history-', went(unified ? 'failed' : 'fail_execute'))
      expect(await account.order(btc, { id: '777' })).toMatchObject({
        state: 'cancelled',
        why: 'Its trigger went off and Bitget could not place it',
      })
      net.answer('/history-', went('cancelled'))
      expect(await account.order(btc, { id: '777' })).toMatchObject({
        state: 'cancelled',
        why: null,
      })
    }
  })

  it('cancels an order where it is', async () => {
    for (const unified of [false, true]) {
      const { net, requests, account } = start({ unified })
      net
        .answer('/cancel-order', NOT_THERE)
        .answer('/cancel-plan-order', ok({ result: 'success' }))
        .answer('/cancel-strategy-order', ok({ orderId: '777' }))
      expect(await account.cancelOrder(btc, '777')).toMatchObject({
        state: 'cancelled',
      })
      expect(requests()).toEqual(
        unified
          ? [
              [`POST ${V3}/cancel-order`, { category: 'SPOT', orderId: '777' }],
              [`POST ${V3}/cancel-strategy-order`, { orderId: '777' }],
            ]
          : [
              [
                `POST ${SPOT}/trade/cancel-order`,
                { symbol: 'BTCUSDT', orderId: '777' },
              ],
              [`POST ${SPOT}/trade/cancel-plan-order`, { orderId: '777' }],
            ],
      )
    }
  })

  it('reads a yes that failed as a no', async () => {
    const { net, account } = start()
    net
      .answer('/cancel-order', NOT_THERE)
      .answer('/cancel-plan-order', ok({ result: 'failure' }))
      .answer('/orderInfo', ok([]))
      .answer('/current-plan-order', ok({ orderList: [] }))
      .answer('/history-plan-order', ok({ orderList: [] }))
    expect(await account.cancelOrder(btc, '777')).not.toMatchObject({
      state: 'cancelled',
    })
  })

  it('shows its money, wherever its kind of account has it', async () => {
    const first = start()
    first.net.answer(
      `${SPOT}/account/assets`,
      ok([
        { coin: 'usdt', available: '968.8', frozen: '30', locked: '1.2' },
        { coin: 'BTC', available: '0.5', frozen: '0', locked: '0' },
      ]),
    )
    const money = [
      { currency: 'USDT', total: '1000', available: '968.8' },
      { currency: 'BTC', total: '0.5', available: '0.5' },
    ]
    expect(await first.account.balances()).toMatchObject(money)
    const second = start({ unified: true })
    second.net.answer(
      '/api/v3/account/assets',
      ok({
        assets: [
          { coin: 'USDT', equity: '1', balance: '1000', available: '968.8' },
          { coin: 'BTC', equity: '1', balance: '0.50', available: '0.5' },
        ],
      }),
    )
    expect(await second.account.balances()).toMatchObject(money)
  })

  it('goes by the permissions of a key that may not say which kind it is', async () => {
    const asks = async (info: unknown) => {
      const { net, account } = start()
      net
        .answer('/account/settings', no('40014', 'Incorrect permissions'))
        .answer('/v3/account/info', info)
        .answer(`${SPOT}/account/assets`, ok([]))
        .answer('/api/v3/account/assets', ok({ assets: [] }))
      await account.balances()
      return net.asked.at(-1)
    }
    const permissions = (...all: Array<string>) => ok({ permissions: all })
    expect(await asks(permissions('uta_trade'))).toBe(
      `${API}/api/v3/account/assets`,
    )
    const classic = `${API}${SPOT}/account/assets`
    expect(await asks(permissions('withdraw'))).toBe(classic)
    expect(await asks(no('40014'))).toBe(classic)
  })

  it('says what a key may not do', async () => {
    const first = start()
    const may = (...authorities: Array<string>) => ok({ authorities })
    first.net.answer(`${SPOT}/account/info`, may('stor'))
    expect(await first.account.check()).toMatch(/^This key may only look/)
    first.net.answer(`${SPOT}/account/info`, may('stor', 'stow'))
    expect(await first.account.check()).toBeNull()
    const second = start({ unified: true })
    const info = (permType: string) =>
      ok({ permType, permissions: ['uta_trade'] })
    second.net.answer('/v3/account/info', info('readonly'))
    expect(await second.account.check()).toMatch(/^This key may only look/)
    second.net.answer('/v3/account/info', info('read_and_write'))
    expect(await second.account.check()).toBeNull()
  })

  it('says that a key is wrong, with the number it has for it', async () => {
    const { net, account } = start()
    const wrong = () => no('40037', 'Apikey does not exist')
    net.answer('/account/', wrong)
    for (const part of ['/account/settings', '/v3/account/info']) {
      net.answer(part, wrong)
    }
    await expect(account.balances()).rejects.toMatchObject({
      kind: 'key',
      said: 'Apikey does not exist (40037)',
    })
  })
})

describe('what an account at Bitget hears', () => {
  async function listen({ unified = false } = {}) {
    const { net, account } = start({ unified })
    net
      .answer('/current-plan-order', ok({ orderList: [] }))
      .answer('/unfilled-orders', ok(unified ? { list: [] } : []))
      .answer('/unfilled-strategy-orders', ok([]))
      .answer('/assets', ok(unified ? { assets: [] } : []))
      .answer('/tickers', lastPrice('50000'))
    const heard: Array<AccountOrder> = []
    const states: Array<string> = []
    account.watchOrders(
      (order) => heard.push(order),
      ({ is }) => states.push(is),
    )
    await until(() => net.sockets.length > 0 && net.socket.sent.length > 0)
    const { socket } = net
    const said = () => socket.sent.filter((frame) => frame !== 'ping')
    const enter = async () => {
      socket.says({ event: 'login', code: 0 })
      await until(() => said().length > 1)
      const { args } = JSON.parse(said()[1])
      socket.says(...args.map((arg: object) => ({ event: 'subscribe', arg })))
      return args
    }
    const say = (arg: object, ...data: Array<object>) =>
      socket.says({ action: 'snapshot', arg, data, ts: AT })
    return { net, socket, said, heard, states, enter, say }
  }
  const ORDERS = { instType: 'SPOT', channel: 'orders', instId: 'default' }
  const PLANS = { ...ORDERS, channel: 'orders-algo' }
  const NEW_ORDERS = { instType: 'UTA', topic: 'order' }
  const STRATEGIES = {
    instType: 'UTA',
    topic: 'strategy-order',
    symbol: 'default',
  }

  it('comes after its key was let in', async () => {
    for (const unified of [false, true]) {
      const { socket, said, states, enter } = await listen({ unified })
      expect(socket.url).toBe(
        `wss://ws.bitget.com/${unified ? 'v3' : 'v2'}/ws/private`,
      )
      const { op, args } = JSON.parse(said()[0])
      expect(op).toBe('login')
      const [{ apiKey, passphrase, timestamp, sign }] = args
      expect([apiKey, passphrase]).toEqual(['my-key', 'my-words'])
      // In seconds.
      expect(Math.abs(Number(timestamp) - Date.now() / 1000)).toBeLessThan(5)
      expect(sign).toBe(
        createHmac('sha256', key.secret)
          .update(`${timestamp}GET/user/verify`)
          .digest('base64'),
      )
      expect(said()).toHaveLength(1)
      expect(states).not.toContain('live')
      expect(await enter()).toEqual(
        unified ? [NEW_ORDERS, STRATEGIES] : [ORDERS, PLANS],
      )
      await until(() => states.at(-1) === 'live')
      expect(states.at(-1)).toBe('live')
    }
  })

  it('is an order from its first word to its last', async () => {
    const news = {
      instId: 'BTCUSDT',
      orderId: '121211',
      clientOid: SHORT,
      price: '49000',
      size: '0.01',
      newSize: '0.01',
      orderType: 'limit',
      force: 'gtc',
      side: 'buy',
      accBaseVolume: '0',
      priceAvg: '0',
      status: 'live',
      cTime: String(AT),
      uTime: String(AT),
    }
    const parts = {
      status: 'partially_filled',
      accBaseVolume: '0.004',
      priceAvg: '49000',
    }
    const end = {
      status: 'filled',
      accBaseVolume: '0.01',
      priceAvg: '48999.5',
      feeDetail: [{ feeCoin: 'BTC', fee: '-0.00001' }],
    }
    const first = await listen()
    await first.enter()
    for (const more of [{}, parts, end]) first.say(ORDERS, { ...news, ...more })
    const second = await listen({ unified: true })
    await second.enter()
    const together = { ...orderRow(), category: 'spot' }
    second.say(NEW_ORDERS, together)
    second.say(NEW_ORDERS, {
      ...together,
      orderStatus: 'partially_filled',
      cumExecQty: '0.004',
      avgPrice: '49000',
    })
    // The same number on another part of the account is another order.
    second.say(NEW_ORDERS, { ...together, category: 'usdt-futures' })
    second.say(NEW_ORDERS, {
      ...together,
      orderStatus: 'filled',
      cumExecQty: '0.01',
      avgPrice: '48999.5',
      feeDetail: [{ feeCoin: 'BTC', fee: '0.00001' }],
    })
    for (const { heard } of [first, second]) {
      expect(heard.map(({ id, state, filled }) => [id, state, filled])).toEqual(
        [
          ['121211', 'open', '0'],
          ['121211', 'open', '0.004'],
          ['121211', 'filled', '0.01'],
        ],
      )
      expect(heard.at(-1)).toMatchObject({
        ownId: SHORT,
        averagePrice: '48999.5',
        fee: { amount: '0.00001', currency: 'BTC' },
      })
    }
  })

  it('follows a stop past its trigger', async () => {
    const { net, heard, enter, say } = await listen()
    await enter()
    const word = { ...planRow(), instId: 'BTCUSDT' }
    net
      .answer('/orderInfo?orderId=777', ok([]))
      .answer('/current-plan-order', ok({ orderList: [planRow()] }))
    say(PLANS, word)
    // Whether it is a stop is in no message, so it asks.
    await until(() => heard.length > 0)
    expect(heard).toMatchObject([
      { id: '777', type: 'market', trigger: stop, state: 'open' },
    ])
    net
      .answer('/current-plan-order', ok({ orderList: [] }))
      .answer(
        '/history-plan-order',
        ok({ orderList: [planRow({ status: 'executed' })] }),
      )
      .answer(
        '/plan-sub-order',
        ok([{ orderId: '888', type: 'market', status: 'success' }]),
      )
      .answer(
        '/orderInfo?orderId=888',
        ok([
          row({
            orderId: '888',
            clientOid: 'other',
            side: 'sell',
            orderType: 'market',
            status: 'filled',
            baseVolume: '0.01',
            priceAvg: '44990',
          }),
        ]),
      )
    say(PLANS, { ...word, status: 'executed' })
    await until(() => heard.length > 1)
    expect(heard).toHaveLength(2)
    expect(heard[1]).toMatchObject({
      id: '777',
      trigger: stop,
      state: 'filled',
      averagePrice: '44990',
    })
  })

  it('is nothing for a key it does not know', async () => {
    const { socket, states, said } = await listen()
    // The way it said it to a made-up one.
    socket.says({ event: 'error', code: 30011, msg: 'Invalid ACCESS_KEY' })
    expect(states.at(-1)).toBe('refused')
    expect(said()).toHaveLength(1)
  })
})
