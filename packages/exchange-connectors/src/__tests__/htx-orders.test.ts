// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Accounts and orders at HTX: the real ones, which answer to its older
 * addresses, and the practice ones, which answer to the newest. Its messages are
 * the ones of its manual with the numbers of each case, and the signatures are
 * made here a second time.
 */
import { createHmac } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { afterEach, describe, expect, it } from 'bun:test'
import { createExchange } from '../core/exchange'
import { htx } from '../exchanges/htx'
import { asSent } from './packed'
import { FakeNet, keptList, until } from './pretend'
import type { Exchange } from '../core/exchange'
import type { AccountOrder, Market, Order } from '../types'

const key = { apiKey: 'my-key', secret: 'my-secret' }
const ID = '6d1b345e-2821-40e2-ad83-4ecb18a06876'
const REAL = 'https://api.htx.com'
const PRACTICE = 'https://testnet-api.htx.com'
const AT = 1_798_605_000_000
/** The newest generation counts in millionths. */
const MICROS = `${AT}000`

const btc: Market = {
  id: 'btcusdt',
  kind: 'spot',
  base: 'BTC',
  quote: 'USDT',
  open: true,
  price: { step: '0.01' },
  size: { step: '0.000001', max: '1000', minWorth: '1' },
  contractSize: 1,
  own: { name: 'BTC-USDT' },
}

let open: Exchange | null = null
afterEach(() => open?.close())

const ok = (data: unknown) => ({ status: 'ok', data })
const ok2 = (data: unknown) => ({ code: 200, message: 'success', data })
const ok6 = (...data: Array<unknown>) => ({ code: '0', msg: '', data })
const no = (code: string, said = 'No') => ({
  status: 'error',
  'err-code': code,
  'err-msg': said,
  data: null,
})
const no2 = (code: number, message = 'No') => ({ code, message })
const no6 = (code: string, msg = 'No') => ({ code, msg, data: [] })
const cutOff = () => {
  throw new TypeError('cut off')
}

const ACCOUNTS = ok([
  { id: 900, type: 'margin', subtype: 'btcusdt', state: 'working' },
  { id: 100009, type: 'spot', subtype: '', state: 'working' },
])
const CONFIG = '/api/v6/account/config'

/** The real account answers to other addresses than the one for practice. */
function start({ paper = false, isWebPage = false, acctLv = '1' } = {}) {
  const net = new FakeNet()
    .answer('/v1/account/accounts?', ACCOUNTS)
    .answer(CONFIG, ok6({ acctLv, perm: 'read_only,trade' }))
    .answer('//api.htx.com/market/depth', {
      status: 'ok',
      ts: AT,
      tick: { bids: [[49_999, 1]], asks: [[50_001, 1]] },
    })
    .answer(
      '/v6/market/books',
      ok6({ bids: [['49999', '1']], asks: [['50001', '1']], ts: MICROS }),
    )
    .answer('symbol=goneusdt', no('bad-request', 'gone'))
    .answer('/market/trade?', last(50_000))
  const exchange = createExchange(htx, {
    network: { ...net.network, isWebPage },
    paper,
    markets: keptList(htx, [btc], { paper }),
  })
  open = exchange
  /** All that was signed, but which account it is. */
  const requests = () =>
    net.sent
      .filter(
        ({ url, headers }) =>
          (url.includes('Signature=') || 'API-SIGN' in headers) &&
          !url.includes('/v1/account/accounts?') &&
          !url.endsWith(CONFIG),
      )
      .map(({ method, url, body }) => [
        `${method} ${unsigned(url)}`,
        body ? JSON.parse(body) : null,
      ])
  return { net, exchange, requests, account: exchange.connect({ key }) }
}
const last = (price: number) => ({
  status: 'ok',
  ts: AT,
  tick: { id: 1, ts: AT, data: [{ price }] },
})

const MARKS = [
  'AccessKeyId',
  'SignatureMethod',
  'SignatureVersion',
  'Timestamp',
  'Signature',
]
/** What was asked, without what signs it. */
function unsigned(url: string): string {
  const { pathname, searchParams } = new URL(url)
  for (const name of MARKS) searchParams.delete(name)
  const said = decodeURIComponent(String(searchParams))
  return said ? `${pathname}?${said}` : pathname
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

/** What is asked of a real account and of one for practice. */
type Case = [name: string, order: Order, real: object, practice: object]

const OLD = {
  'account-id': '100009',
  symbol: 'btcusdt',
  source: 'spot-api',
  'client-order-id': ID,
}
const NEW = { instId: 'BTC-USDT', tdMode: 'cross' }
/** Our id in the letters the newest generation takes. */
const isShort = expect.stringMatching(/^[0-9a-f]{32}$/)

describe('an order at HTX', () => {
  const cases: Array<Case> = [
    [
      'limit',
      limit,
      { ...OLD, type: 'buy-limit', price: '49000', amount: '0.01' },
      { side: 'buy', ordType: 'limit', px: '49000', sz: '0.01' },
    ],
    [
      'limit, only as a maker',
      { ...limit, side: 'sell', postOnly: true },
      { ...OLD, type: 'sell-limit-maker', price: '49000', amount: '0.01' },
      { side: 'sell', ordType: 'post_only', px: '49000', sz: '0.01' },
    ],
    [
      'a purchase at market, for money',
      { ...market, size: { money: '600' } },
      { ...OLD, type: 'buy-market', amount: '600' },
      { side: 'buy', ordType: 'market', sz: '600', tgtCcy: 'quote_ccy' },
    ],
    [
      'a purchase at market of so many coins',
      market,
      // It has none of these, so it is one with the worst price it may have.
      { ...OLD, type: 'buy-ioc', price: '52500', amount: '0.01' },
      { side: 'buy', ordType: 'market', sz: '0.01', tgtCcy: 'base_ccy' },
    ],
    [
      'a sale at market',
      { ...market, side: 'sell' },
      { ...OLD, type: 'sell-market', amount: '0.01' },
      { side: 'sell', ordType: 'market', sz: '0.01', tgtCcy: 'base_ccy' },
    ],
  ]
  for (const [name, order, real, practice] of cases) {
    it(name, async () => {
      const first = start()
      first.net.answer('/orders/place', ok('59378'))
      expect(await first.account.placeOrder(order)).toMatchObject({
        state: 'accepted',
        id: '59378',
      })
      expect(first.requests()).toEqual([['POST /v1/order/orders/place', real]])
      first.exchange.close()

      const second = start({ paper: true })
      second.net.answer(
        'POST',
        ok6({ ordId: '312269865356374016', sCode: '0', sMsg: '' }),
      )
      expect(
        await second.account.placeOrder({ ...order, mode: 'paper' }),
      ).toMatchObject({ state: 'accepted', id: '312269865356374016' })
      expect(second.requests()).toEqual([
        ['POST /api/v6/trade/order', { ...NEW, ...practice, clOrdId: isShort }],
      ])
    })
  }

  it('for coins at market takes the worst price somebody says', async () => {
    const { net, requests, account } = start()
    net.answer('/orders/place', ok('1'))
    await account.placeOrder({ ...market, worstPrice: '50500' })
    expect(requests().at(-1)?.[1]).toMatchObject({
      type: 'buy-ioc',
      price: '50500',
    })
  })

  it('is filed by the mode of a practice account', async () => {
    const { net, requests, account } = start({ paper: true, acctLv: '11' })
    net.answer('POST', ok6({ ordId: '1', sCode: '0' }))
    await account.placeOrder({ ...limit, mode: 'paper' })
    expect(requests()[0][1]).toMatchObject({ tdMode: 'cash' })
  })

  it('is signed the way each manual says, and carries no mark', async () => {
    const first = start()
    first.net.answer('/orders/place', ok('1')).answer('/order/history', ok([]))
    await first.account.placeOrder(limit)
    await first.account.pastOrders()
    const sent = first.net.sent.filter(({ url }) => url.includes('Signature='))
    expect(sent).toHaveLength(3)
    for (const { method, url, body, headers } of sent) {
      const [address, query] = url.split('?')
      const [said, seal] = query.split('&Signature=')
      const names = said.split('&').map((each) => each.split('=')[0])
      expect(names).toEqual([...names].sort())
      const about = new URLSearchParams(said)
      expect(about.get('AccessKeyId')).toBe('my-key')
      const at = Date.parse(`${about.get('Timestamp')}Z`)
      expect(Math.abs(at - Date.now())).toBeLessThan(5_000)
      expect(decodeURIComponent(seal)).toBe(
        createHmac('sha256', key.secret)
          .update(
            [method, 'api.htx.com', address.replace(REAL, ''), said].join('\n'),
          )
          .digest('base64'),
      )
      expect(headers).toEqual(
        body ? { 'Content-Type': 'application/json' } : {},
      )
    }

    const second = start({ paper: true })
    second.net
      .answer('POST', ok6({ ordId: '1', sCode: '0' }))
      .answer('/orders-history', ok6())
    await second.account.placeOrder({ ...limit, mode: 'paper' })
    await second.account.pastOrders()
    expect(second.net.sent).toHaveLength(4)
    for (const { method, url, headers } of second.net.sent) {
      const { origin, host, pathname, searchParams } = new URL(url)
      expect(origin).toBe(PRACTICE)
      const {
        'API-KEY': apiKey,
        'API-SIGN': seal,
        'API-TIMESTAMP': at,
        ...rest
      } = headers
      expect(apiKey).toBe('my-key')
      expect(rest).toEqual({ 'Content-Type': 'application/json' })
      searchParams.set('timestamp', at)
      searchParams.sort()
      expect(seal).toBe(
        createHmac('sha256', key.secret)
          .update([method, host, pathname, String(searchParams)].join('\n'))
          .digest('base64'),
      )
    }
    // `tag` would be the mark of a broker.
    expect(second.requests()[0][1]).not.toHaveProperty('tag')
  })

  it('that got lost is looked for by our id, in every place there is', async () => {
    const { net, requests, account } = start()
    net
      .answer('/orders/place', cutOff)
      .answer('/getClientOrder', no('base-record-invalid', 'record invalid'))
      .answer('/algo-orders/specific', ok2(null))
    // Neither place knows it moments later, so it never arrived.
    expect(await account.placeOrder(limit)).toMatchObject({ state: 'refused' })
    expect(
      requests()
        .slice(1, 3)
        .map(([what]) => what),
    ).toEqual([
      `GET /v1/order/orders/getClientOrder?clientOrderId=${ID}`,
      `GET /v2/algo-orders/specific?clientOrderId=${ID}`,
    ])
    net.answer('/getClientOrder', ok(row()))
    expect(await account.placeOrder(limit)).toMatchObject({
      state: 'accepted',
      id: '59378',
    })
  }, 30_000)

  it('is refused in words that help', async () => {
    const { net, account } = start()
    net.answer(
      '/orders/place',
      no(
        'order-accountbalance-error',
        'Account balance not enough, left: `0.6`',
      ),
    )
    expect(await account.placeOrder(limit)).toMatchObject({
      state: 'refused',
      error: { said: 'There is not enough in the spot account for this order' },
    })
    const second = start({ paper: true })
    // It says yes to the list and no to the order in it.
    second.net.answer('POST', {
      code: '1',
      msg: '',
      data: [{ ordId: '', sCode: '121003', sMsg: 'Insufficient balance' }],
    })
    expect(
      await second.account.placeOrder({ ...limit, mode: 'paper' }),
    ).toMatchObject({
      state: 'refused',
      error: { said: 'Insufficient balance' },
    })
  })

  it('may come from a web page, unless it is for practice', async () => {
    const { net, account } = start({ isWebPage: true })
    net.answer('/orders/place', ok('59378'))
    expect(await account.placeOrder(limit)).toMatchObject({
      state: 'accepted',
    })
    const second = start({ isWebPage: true, paper: true })
    expect(
      await second.account.placeOrder({ ...limit, mode: 'paper' }),
    ).toMatchObject({ state: 'refused', error: { kind: 'needs-app' } })
    expect(second.net.sent).toEqual([])
  })
})

/** An order of a real account, the way it is asked for one at a time. */
const row = (more: object = {}) => ({
  id: 59378,
  symbol: 'btcusdt',
  'account-id': 100009,
  'client-order-id': ID,
  amount: '0.010000000000000000',
  price: '49000.000000000000000000',
  'created-at': AT,
  type: 'buy-limit',
  'field-amount': '0.0',
  'field-cash-amount': '0.0',
  'field-fees': '0.0',
  'finished-at': 0,
  source: 'spot-api',
  state: 'submitted',
  'canceled-at': 0,
  ...more,
})
/** The same in the list of what is open, which has other names for the parts. */
const openRow = (more: object = {}) => {
  const {
    'field-amount': _one,
    'field-cash-amount': _two,
    'field-fees': _three,
    ...rest
  } = row()
  return {
    ...rest,
    'filled-amount': '0.0',
    'filled-cash-amount': '0.0',
    'filled-fees': '0.0',
    ...more,
  }
}
/** One that waits for its trigger. */
const waitRow = (more: object = {}) => ({
  accountId: 100009,
  source: 'api',
  clientOrderId: ID,
  symbol: 'btcusdt',
  orderSize: '0.01',
  orderSide: 'sell',
  timeInForce: 'ioc',
  orderType: 'market',
  stopPrice: '45000',
  orderOrigTime: AT,
  lastActTime: AT,
  orderStatus: 'created',
  ...more,
})
/** What was traded for an order, with what it cost. */
const tradeRow = (more: object = {}) => ({
  symbol: 'btcusdt',
  'fee-currency': 'btc',
  source: 'spot-api',
  price: '48999.5',
  'created-at': AT + 1,
  role: 'taker',
  'order-id': 59378,
  'match-id': 5014,
  'trade-id': 1085,
  'filled-amount': '0.010000000000000000',
  'filled-fees': '0.00002',
  'filled-points': '0.0',
  'fee-deduct-currency': '',
  id: 313288753120940,
  type: 'buy-limit',
  ...more,
})
/** An order of a practice account. */
const orderRow = (more: object = {}) => ({
  instType: 'SPOT',
  instId: 'BTC-USDT',
  ordId: '59378',
  clOrdId: ID,
  algoId: '',
  algoClOrdId: '',
  source: 'api',
  side: 'buy',
  ordType: 'limit',
  px: '49000',
  sz: '0.01',
  tgtCcy: '',
  accFillSz: '0',
  avgPx: '',
  fee: '0',
  feeCcy: 'BTC',
  state: 'live',
  cancelSource: '',
  cTime: MICROS,
  uTime: `${AT + 1}000`,
  ...more,
})
const algoRow = (more: object = {}) => ({
  instType: 'SPOT',
  instId: 'BTC-USDT',
  algoId: '777',
  algoClOrdId: ID,
  side: 'sell',
  sz: '0.01',
  tgtCcy: 'base_ccy',
  tpTrigPx: '',
  tpOrdPx: '',
  slTrigPx: '45000',
  slOrdPx: '-1',
  state: 'live',
  ordList: null,
  actualSide: '',
  failCode: '',
  cTime: MICROS,
  uTime: MICROS,
  ...more,
})

describe('a stop at HTX', () => {
  const waits = {
    accountId: 100009,
    symbol: 'btcusdt',
    clientOrderId: ID,
    orderSide: 'sell',
  }
  const cases: Array<Case> = [
    [
      'that sells at market',
      { ...market, side: 'sell', trigger: stop },
      {
        ...waits,
        orderType: 'market',
        timeInForce: 'ioc',
        orderSize: '0.01',
        stopPrice: '45000',
      },
      {
        side: 'sell',
        sz: '0.01',
        tgtCcy: 'base_ccy',
        slTrigPx: '45000',
        slOrdPx: '-1',
      },
    ],
    [
      'and a target with a price',
      { ...limit, side: 'sell', price: '59000', trigger: target },
      {
        ...waits,
        orderType: 'limit',
        timeInForce: 'gtc',
        orderPrice: '59000',
        orderSize: '0.01',
        stopPrice: '60000',
      },
      { side: 'sell', sz: '0.01', tpTrigPx: '60000', tpOrdPx: '59000' },
    ],
    [
      'that buys so many coins once the price has risen',
      { ...market, trigger: { ...stop, price: '60000' } },
      {
        ...waits,
        orderSide: 'buy',
        orderType: 'limit',
        timeInForce: 'ioc',
        orderPrice: '63000',
        orderSize: '0.01',
        stopPrice: '60000',
      },
      { side: 'buy', sz: '0.01', slTrigPx: '60000', slOrdPx: '63000' },
    ],
    [
      'that buys for so much money',
      {
        ...market,
        size: { money: '600' },
        trigger: { ...stop, price: '60000' },
      },
      {
        ...waits,
        orderSide: 'buy',
        orderType: 'market',
        timeInForce: 'ioc',
        orderValue: '600',
        stopPrice: '60000',
      },
      {
        side: 'buy',
        sz: '600',
        tgtCcy: 'quote_ccy',
        slTrigPx: '60000',
        slOrdPx: '-1',
      },
    ],
  ]
  for (const [name, order, real, practice] of cases) {
    it(name, async () => {
      const first = start()
      first.net.answer('POST', ok2({ clientOrderId: ID }))
      expect(await first.account.placeOrder(order)).toMatchObject({
        state: 'accepted',
        id: ID,
      })
      expect(first.requests()).toEqual([['POST /v2/algo-orders', real]])
      first.exchange.close()

      const second = start({ paper: true })
      second.net.answer('POST', ok6({ algoId: '777', sCode: '0', sMsg: '' }))
      expect(
        await second.account.placeOrder({ ...order, mode: 'paper' }),
      ).toMatchObject({ state: 'accepted', id: '777' })
      expect(second.requests()).toEqual([
        [
          'POST /api/v6/algo/order',
          {
            ...NEW,
            ...practice,
            algoOrdType: 'conditional',
            algoClOrdId: isShort,
          },
        ],
      ])
    })
  }

  const sale = { ...market, side: 'sell', trigger: stop } as const

  it('whose price was passed already is never sent to a real account', async () => {
    const { net, account, requests } = start()
    net
      .answer('POST', ok2({ clientOrderId: ID }))
      .answer('//api.htx.com/market/depth', {
        status: 'ok',
        ts: AT,
        tick: { bids: [[44_899, 1]], asks: [[44_901, 1]] },
      })
    // Below its price it would wait for the way up, and sell at a target.
    expect(await account.placeOrder(sale)).toMatchObject({
      state: 'refused',
      error: {
        message: 'The price of btcusdt is 44900 and past 45000 already',
      },
    })
    expect(requests()).toEqual([])
  })

  it('that got lost is found among those that wait', async () => {
    const { net, account } = start()
    net
      .answer('POST', cutOff)
      .answer('/getClientOrder', no('base-record-invalid'))
      .answer('/algo-orders/specific', ok2(waitRow()))
    expect(await account.placeOrder(sale)).toMatchObject({
      state: 'accepted',
      id: ID,
    })
  }, 20_000)

  it('needs the app, the only thing of a real account that does', async () => {
    const { net, account, requests } = start({ isWebPage: true })
    expect(await account.placeOrder(sale)).toMatchObject({
      state: 'refused',
      error: { kind: 'needs-app' },
    })
    // What a page may see is all the rest, and it is not told of an error.
    net.answer('/openOrders', ok([openRow()]))
    expect(await account.openOrders()).toMatchObject([{ id: '59378' }])
    expect(requests().map(([what]) => what)).toEqual([
      'GET /v1/order/openOrders?account-id=100009&size=500',
    ])
  })
})

const ends: Array<
  [name: string, real: object, practice: object, expected: object]
> = [
  [
    'that filled',
    {
      state: 'filled',
      'field-amount': '0.010000000000000000',
      'field-cash-amount': '489.995000000000000000',
      'finished-at': AT + 1,
    },
    {
      state: 'filled',
      accFillSz: '0.01',
      avgPx: '48999.5',
      fee: '-0.00002',
    },
    {
      state: 'filled',
      type: 'limit',
      price: '49000',
      size: '0.01',
      filled: '0.01',
      averagePrice: '48999.5',
      fee: { amount: '0.00002', currency: 'BTC' },
      createdAt: AT,
      updatedAt: AT + 1,
    },
  ],
  [
    'that was taken back half way',
    {
      state: 'partial-canceled',
      'field-amount': '0.01',
      amount: '0.02',
      'field-cash-amount': '489.995',
      'canceled-at': AT + 1,
    },
    {
      state: 'canceled',
      sz: '0.02',
      accFillSz: '0.01',
      avgPx: '48999.5',
      fee: '-0.00002',
      cancelSource: '1',
    },
    { state: 'cancelled', filled: '0.01', size: '0.02', updatedAt: AT + 1 },
  ],
  [
    'for money, with a crumb of it left',
    {
      type: 'buy-market',
      state: 'partial-canceled',
      amount: '490',
      price: '0.0',
      'field-amount': '0.01',
      'field-cash-amount': '489.995',
    },
    {
      ordType: 'market',
      tgtCcy: 'quote_ccy',
      state: 'canceled',
      px: '',
      sz: '490',
      accFillSz: '0.01',
      avgPx: '48999.5',
      fee: '-0.00002',
      cancelSource: '',
    },
    {
      state: 'filled',
      type: 'market',
      price: null,
      size: '0.01',
      filled: '0.01',
      averagePrice: '48999.5',
    },
  ],
  [
    'of so many coins at market',
    {
      type: 'buy-ioc',
      state: 'filled',
      price: '52500',
      'field-amount': '0.01',
      'field-cash-amount': '489.995',
    },
    {
      ordType: 'market',
      tgtCcy: 'base_ccy',
      state: 'filled',
      px: '',
      accFillSz: '0.01',
      avgPx: '48999.5',
      fee: '-0.00002',
    },
    { state: 'filled', type: 'market', price: null, size: '0.01' },
  ],
]

describe('an account at HTX', () => {
  for (const [name, real, practice, expected] of ends) {
    it(`tells of an order ${name}`, async () => {
      const first = start()
      first.net
        .answer('/v1/order/orders/59378', ok(row(real)))
        .answer('/matchresults', ok([tradeRow()]))
      const second = start({ paper: true })
      second.net.answer(
        '/trade/order?instId=BTC-USDT&ordId=59378',
        ok6(orderRow(practice)),
      )
      for (const { account } of [first, second]) {
        const found = await account.order(btc, { id: '59378' })
        expect(found).toMatchObject({ id: '59378', ownId: ID, ...expected })
      }
    })
  }

  it('says what a fee was paid in', async () => {
    const { net, account } = start()
    const paid = async (more: object) => {
      net
        .answer(
          '/v1/order/orders/59378',
          ok(
            row({
              state: 'filled',
              'field-amount': '0.01',
              'field-cash-amount': '489.995',
            }),
          ),
        )
        .answer('/matchresults', ok([tradeRow(more)]))
      return (await account.order(btc, { id: '59378' }))?.fee
    }
    const points = { 'filled-fees': '0', 'filled-points': '0.98' }
    expect(await paid({ ...points, 'fee-deduct-currency': 'hbpoint' })).toEqual(
      { amount: '0.98', currency: 'POINT' },
    )
    expect(await paid({ ...points, 'fee-deduct-currency': 'ht' })).toEqual({
      amount: '0.98',
      currency: 'HTX',
    })
  })

  it('lists what is open, and tells a stop from a target by the price', async () => {
    const { net, account, requests } = start()
    net
      .answer(
        '/algo-orders/opening',
        ok2([
          waitRow({ clientOrderId: 'one' }),
          waitRow({ clientOrderId: 'two', stopPrice: '60000' }),
          waitRow({
            clientOrderId: 'three',
            stopPrice: '51000',
            orderSide: 'buy',
          }),
          waitRow({ clientOrderId: 'four', symbol: 'goneusdt' }),
        ]),
      )
      .answer(
        'from=1000&',
        ok([openRow({ id: 999, 'filled-amount': '0.002' })]),
      )
      .answer(
        '/openOrders',
        ok(Array.from({ length: 500 }, (__, i) => openRow({ id: 1_499 - i }))),
      )
    net.answer(
      '/matchresults',
      ok([tradeRow({ 'order-id': 999, 'filled-amount': '0.002' })]),
    )
    const all = await account.openOrders()
    const find = (id: string) => all.find((each) => each.id === id)
    // Nothing is said of a market that nobody lists.
    expect(all).toHaveLength(504)
    expect(find('1499')).toMatchObject({
      market: btc,
      price: '49000',
      averagePrice: null,
      state: 'open',
    })
    expect(find('999')).toMatchObject({
      filled: '0.002',
      averagePrice: '48999.5',
      state: 'open',
    })
    expect(find('one')).toMatchObject({ trigger: stop, type: 'market' })
    expect(find('two')).toMatchObject({ trigger: target })
    expect(find('three')).toMatchObject({
      side: 'buy',
      trigger: { kind: 'stop', price: '51000' },
    })
    expect(requests()).toHaveLength(4)
  })

  it('lists what is open for practice', async () => {
    const { net, account } = start({ paper: true })
    net
      .answer('/trade/orders-pending', ok6(orderRow()))
      .answer(
        '/algo/orders-pending?algoOrdType=conditional',
        ok6(
          algoRow(),
          algoRow({
            algoId: '778',
            slTrigPx: '',
            tpTrigPx: '60000',
            tpOrdPx: '59000',
          }),
        ),
      )
      .answer(
        '/algo/orders-pending?algoOrdType=oco',
        ok6(algoRow({ algoId: '779', tpTrigPx: '60000', tpOrdPx: '-1' })),
      )
    expect(await account.openOrders()).toMatchObject([
      { id: '59378', type: 'limit', trigger: null, state: 'open' },
      { id: '777', type: 'market', trigger: stop, state: 'open' },
      { id: '778', type: 'limit', price: '59000', trigger: target },
      { id: '779', trigger: stop, otherTrigger: target },
    ])
  })

  it('follows a stop to what it became, and says why one is gone', async () => {
    const real = start()
    real.net
      .answer(
        '/algo-orders/specific',
        ok2(waitRow({ orderStatus: 'triggered', orderId: '888' })),
      )
      .answer(
        '/v1/order/orders/888',
        ok(
          row({
            id: 888,
            type: 'sell-market',
            price: '0.0',
            state: 'filled',
            'field-amount': '0.01',
            'field-cash-amount': '449.9',
          }),
        ),
      )
      .answer('/matchresults', ok([]))
    const practice = start({ paper: true })
    practice.net
      .answer('ordId=777', no6('104502', 'Order does not exist'))
      .answer(
        'algoId=777',
        ok6(algoRow({ state: 'effective', ordList: [{ ordId: '888' }] })),
      )
      .answer(
        'ordId=888',
        ok6(
          orderRow({
            ordId: '888',
            clOrdId: '',
            algoId: '777',
            algoClOrdId: ID,
            source: 'tpsl',
            side: 'sell',
            ordType: 'market',
            tgtCcy: 'base_ccy',
            px: '',
            state: 'filled',
            accFillSz: '0.01',
            avgPx: '44990',
            fee: '-0.9',
            feeCcy: 'USDT',
          }),
        ),
      )
    const why = 'Its price came and HTX could not place it'
    for (const [{ account }, id] of [
      [real, ID],
      [practice, '777'],
    ] as const) {
      expect(await account.order(btc, { id })).toMatchObject({
        id,
        ownId: ID,
        side: 'sell',
        state: 'filled',
        filled: '0.01',
        averagePrice: '44990',
      })
    }
    real.net.answer(
      '/algo-orders/specific',
      ok2(waitRow({ orderStatus: 'rejected', errMessage: 'No balance' })),
    )
    practice.net.answer(
      'algoId=777',
      ok6(algoRow({ state: 'failed', failCode: '121003' })),
    )
    expect(await real.account.order(btc, { id: ID })).toMatchObject({
      state: 'refused',
      why: `${why}: No balance`,
    })
    expect(await practice.account.order(btc, { id: '777' })).toMatchObject({
      state: 'refused',
      why: `${why} (121003)`,
    })
  })

  it('cancels an order where it is', async () => {
    const { net, requests, account } = start()
    net
      .answer('/59378/submitcancel', ok('59378'))
      .answer('/cancellation', ok2({ accepted: [ID], rejected: [] }))
    for (const id of ['59378', ID]) {
      expect(await account.cancelOrder(btc, id)).toMatchObject({
        state: 'cancelled',
      })
    }
    // One that waits goes by our id, so its place is known.
    expect(requests()).toEqual([
      ['POST /v1/order/orders/59378/submitcancel', {}],
      ['POST /v2/algo-orders/cancellation', { clientOrderIds: [ID] }],
    ])

    const second = start({ paper: true })
    second.net
      .answer('DELETE https://testnet-api.htx.com/api/v6/trade/order', {
        code: '1',
        msg: '',
        data: [{ ordId: '777', sCode: '104502', sMsg: 'does not exist' }],
      })
      .answer('/algo/orders', ok6({ algoId: '777', sCode: '0', sMsg: '' }))
    expect(await second.account.cancelOrder(btc, '777')).toMatchObject({
      state: 'cancelled',
    })
    const { instId } = NEW
    expect(second.requests()).toEqual([
      ['DELETE /api/v6/trade/order', { instId, ordId: '777' }],
      ['DELETE /api/v6/algo/orders', [{ instId, algoId: '777' }]],
    ])
  })

  it('reads a yes that names it among the refused as a no', async () => {
    const { net, account } = start()
    net
      .answer('/cancellation', ok2({ accepted: [], rejected: [ID] }))
      .answer('/algo-orders/specific', ok2(null))
    expect(await account.cancelOrder(btc, ID)).not.toMatchObject({
      state: 'cancelled',
    })
  })

  it('has what is over, and what it cost', async () => {
    const { net, account } = start()
    net
      .answer(
        '/order/history',
        ok([
          row({
            state: 'filled',
            'field-amount': '0.01',
            'field-cash-amount': '489.995',
          }),
          // Of an account with borrowed money.
          row({ id: 60000, 'account-id': 900, state: 'filled' }),
        ]),
      )
      .answer(
        '/matchresults',
        ok([tradeRow(), tradeRow({ 'trade-id': 1, source: 'margin-api' })]),
      )
    expect(await account.pastOrders()).toMatchObject([
      { id: '59378', state: 'filled', averagePrice: '48999.5' },
    ])
    const second = start({ paper: true })
    second.net
      .answer(
        '/trade/orders-history',
        ok6(orderRow({ state: 'filled', accFillSz: '0.01', avgPx: '48999.5' })),
      )
      .answer(
        '/algo/orders-history',
        ok6(
          algoRow({ state: 'canceled' }),
          algoRow({ algoId: '778', state: 'effective' }),
        ),
      )
    expect(await second.account.pastOrders()).toMatchObject([
      { id: '59378', state: 'filled' },
      { id: '777', state: 'cancelled', trigger: stop },
    ])
  })

  it('shows its money, wherever its kind of account has it', async () => {
    const money = [
      { currency: 'USDT', total: '1000', available: '968.8' },
      { currency: 'BTC', total: '0.5', available: '0.5' },
    ]
    const first = start()
    first.net.answer(
      '/accounts/100009/balance',
      ok({
        id: 100009,
        type: 'spot',
        state: 'working',
        list: [
          { currency: 'usdt', type: 'trade', balance: '968.8' },
          { currency: 'usdt', type: 'frozen', balance: '31.200' },
          { currency: 'btc', type: 'trade', balance: '0.5' },
          { currency: 'btc', type: 'frozen', balance: '0' },
          { currency: 'btc', type: 'loan', balance: '-1' },
          { currency: 'eth', type: 'trade', balance: '0' },
        ],
      }),
    )
    expect(await first.account.balances()).toMatchObject(money)
    const second = start({ paper: true })
    second.net.answer(
      '/v6/account/balance',
      ok6({
        details: [
          { ccy: 'USDT', eq: '1000', availBal: '968.8', availEq: '' },
          { ccy: 'BTC', eq: '0.50', availBal: '0.4', availEq: '0.5' },
          { ccy: 'ETH', eq: '0', availBal: '0', availEq: '0' },
        ],
      }),
    )
    expect(await second.account.balances()).toMatchObject(money)
  })

  it('says what a key may not do', async () => {
    const { net, account, requests } = start()
    const may = (permission: string) =>
      ok2([{ accessKey: 'my-key', status: 'normal', permission }])
    net.answer('/v2/user/uid', ok2(63628520))
    net.answer('/v2/user/api-key', may('readOnly'))
    expect(await account.check()).toMatch(/^This key may only look/)
    expect(requests().at(-1)?.[0]).toBe(
      'GET /v2/user/api-key?accessKey=my-key&uid=63628520',
    )
    net.answer('/v2/user/api-key', may('readOnly,trade'))
    expect(await account.check()).toBeNull()
    // Of a sub-account only the account above it may ask.
    net.answer('/v2/user/api-key', no2(2002, 'invalid.field.value'))
    expect(await account.check()).toBeNull()
    const second = start({ paper: true })
    expect(await second.account.check()).toBeNull()
    second.net.answer(CONFIG, ok6({ acctLv: '1', perm: 'read_only' }))
    expect(await second.account.check()).toMatch(/^This key may only look/)
  })

  it('says that a key is wrong, with the word it has for it', async () => {
    const wrong = [
      [
        start(),
        no(
          'api-signature-not-valid',
          'Signature not valid: Incorrect Access key',
        ),
        'Signature not valid: Incorrect Access key (api-signature-not-valid)',
      ],
      [
        start({ paper: true }),
        no6('111300', 'Invalid API Key'),
        'Invalid API Key (111300)',
      ],
    ] as const
    for (const [{ net, account }, answer, said] of wrong) {
      for (const part of ['/v1/account/accounts?', CONFIG]) {
        net.answer(part, answer)
      }
      await expect(account.balances()).rejects.toMatchObject({
        kind: 'key',
        said,
      })
    }
  })
})

describe('what an account at HTX hears', () => {
  const packed = (frame: unknown) => asSent(gzipSync(JSON.stringify(frame)))

  async function listen({ paper = false } = {}) {
    const { net, account } = start({ paper })
    net
      .answer('/algo-orders/opening', ok2([]))
      .answer('/openOrders', ok([]))
      .answer('/matchresults', ok([]))
      .answer('/orders-pending', ok6())
    const heard: Array<AccountOrder> = []
    const states: Array<string> = []
    account.watchOrders(
      (order) => heard.push(order),
      ({ is }) => states.push(is),
    )
    await until(() => net.sockets.length > 0 && net.socket.sent.length > 0)
    const { socket } = net
    const said = () =>
      socket.sent
        .filter((frame) => frame !== 'ping')
        .map((frame) => JSON.parse(frame))
    const push = (ch: string, data: object) =>
      socket.says({ action: 'push', ch, data })
    const tell = (channel: string, ...data: Array<object>) =>
      socket.says(packed({ arg: { channel, instType: 'ANY' }, data }))
    return { net, socket, said, heard, states, push, tell }
  }

  // Its manual does not say which name comes back, so either one is right.
  const ORDERS = 'orders#btcusdt'
  const TRADES = 'trade.clearing#*#0'

  it('comes after its key was let in', async () => {
    const { socket, said, states } = await listen()
    expect(socket.url).toBe('wss://api.htx.com/ws/v2')
    const [{ action, ch, params }] = said()
    expect([action, ch]).toEqual(['req', 'auth'])
    const { signature, authType, ...about } = params
    expect(authType).toBe('api')
    expect(about).toMatchObject({
      accessKey: 'my-key',
      signatureMethod: 'HmacSHA256',
      signatureVersion: '2.1',
    })
    expect(signature).toBe(
      createHmac('sha256', key.secret)
        .update(
          ['GET', 'api.htx.com', '/ws/v2', new URLSearchParams(about)].join(
            '\n',
          ),
        )
        .digest('base64'),
    )
    expect(said()).toHaveLength(1)
    expect(states).not.toContain('live')
    socket.says({ action: 'req', code: 200, ch: 'auth', data: {} })
    await until(() => said().length > 2)
    expect(said().slice(1)).toEqual([
      { action: 'sub', ch: 'orders#*' },
      { action: 'sub', ch: 'trade.clearing#*#0' },
    ])
    for (const { ch: name } of said().slice(1)) {
      socket.says({ action: 'sub', code: 200, ch: name, data: {} })
    }
    await until(() => states.at(-1) === 'live')
    expect(states.at(-1)).toBe('live')
    // It hangs up on somebody who does not answer.
    socket.says({ action: 'ping', data: { ts: 1575537778295 } })
    expect(said().at(-1)).toEqual({
      action: 'pong',
      data: { ts: 1575537778295 },
    })
  })

  it('comes to a practice account the newest way', async () => {
    const { socket, said, states } = await listen({ paper: true })
    expect(socket.url).toBe('wss://testnet-api.htx.com/ws/v6/private/business')
    const [{ op, args }] = said()
    const [{ accessKey, timestamp, sign }] = args
    expect([op, accessKey]).toEqual(['login', 'my-key'])
    expect(sign).toBe(
      createHmac('sha256', key.secret)
        .update(
          [
            'GET',
            'testnet-api.htx.com',
            '/ws/v6/private/business',
            new URLSearchParams({ timestamp }),
          ].join('\n'),
        )
        .digest('base64'),
    )
    socket.says(packed({ event: 'login', code: '0', msg: '' }))
    await until(() => said().length > 2)
    const joined = said().slice(1)
    expect(joined).toEqual(
      ['orders', 'orders-algo'].map((channel) => ({
        id: channel,
        op: 'subscribe',
        args: [{ channel, instType: 'ANY' }],
      })),
    )
    for (const { args: all } of joined) {
      socket.says(packed({ event: 'subscribe', arg: all[0] }))
    }
    await until(() => states.at(-1) === 'live')
    expect(states.at(-1)).toBe('live')
  })

  it('is an order from its first word to its last', async () => {
    const first = await listen()
    first.socket.says({ action: 'req', code: 200, ch: 'auth', data: {} })
    const word = {
      symbol: 'btcusdt',
      orderId: 59378,
      clientOrderId: ID,
      type: 'buy-limit',
      orderSource: 'spot-api',
    }
    first.push(ORDERS, {
      ...word,
      eventType: 'creation',
      orderStatus: 'submitted',
      orderPrice: '49000',
      orderSize: '0.01',
      orderCreateTime: AT,
      accountId: 100009,
    })
    const traded = (tradeId: number, tradeVolume: string, sum: string) => ({
      ...word,
      eventType: 'trade',
      tradePrice: '49000',
      tradeVolume,
      tradeId,
      tradeTime: AT + tradeId,
      aggressor: true,
      remainAmt: sum === '0.01' ? '0' : '0.006',
      execAmt: sum,
      orderSize: '0.01',
      orderPrice: '49000',
      orderStatus: sum === '0.01' ? 'filled' : 'partial-filled',
    })
    const cleared = (tradeId: number, tradeVolume: string, fee: string) => ({
      eventType: 'trade',
      symbol: 'btcusdt',
      orderId: 59378,
      clientOrderId: ID,
      orderSide: 'buy',
      orderType: 'buy-limit',
      source: 'spot-api',
      tradePrice: '49000',
      tradeVolume,
      tradeTime: AT + tradeId,
      tradeId,
      transactFee: fee,
      feeCurrency: 'btc',
      feeDeduct: '0',
      feeDeductType: '',
    })
    first.push(ORDERS, traded(1, '0.004', '0.004'))
    first.push(TRADES, cleared(1, '0.004', '0.000008'))
    first.push(ORDERS, traded(2, '0.006', '0.01'))
    first.push(TRADES, cleared(2, '0.006', '0.000012'))
    const second = await listen({ paper: true })
    second.socket.says(packed({ event: 'login', code: '0' }))
    const { fee: _fee, ...told } = orderRow()
    second.tell('orders', { ...told, accFee: '0' })
    second.tell('orders', {
      ...told,
      state: 'partially_filled',
      accFillSz: '0.004',
      avgPx: '49000',
      accFee: '-0.000008',
    })
    second.tell('orders', {
      ...told,
      state: 'filled',
      accFillSz: '0.01',
      avgPx: '49000',
      accFee: '-0.00002',
    })
    for (const { heard } of [first, second]) {
      await until(() => heard.at(-1)?.state === 'filled')
      expect(heard[0]).toMatchObject({ id: '59378', state: 'open' })
      expect(heard.map(({ filled }) => filled)).toContain('0.004')
      expect(heard.at(-1)).toMatchObject({
        id: '59378',
        ownId: ID,
        state: 'filled',
        filled: '0.01',
        averagePrice: '49000',
        fee: { amount: '0.00002', currency: 'BTC' },
      })
    }
  })

  it('counts one for money by what it bought', async () => {
    const { socket, push, heard } = await listen()
    socket.says({ action: 'req', code: 200, ch: 'auth', data: {} })
    const word = {
      eventType: 'trade',
      symbol: 'btcusdt',
      orderId: 59378,
      clientOrderId: ID,
      type: 'buy-market',
      orderSource: 'spot-api',
      orderValue: '490',
    }
    push(ORDERS, {
      ...word,
      tradePrice: '48999.5',
      tradeVolume: '0.01',
      tradeId: 7,
      tradeTime: AT,
      // In money.
      execAmt: '489.995',
      remainAmt: '0.005',
      orderStatus: 'filled',
    })
    push(TRADES, {
      symbol: 'btcusdt',
      orderId: 59378,
      clientOrderId: ID,
      orderSide: 'buy',
      source: 'spot-api',
      tradePrice: '48999.5',
      tradeVolume: '0.01',
      tradeId: 7,
      tradeTime: AT,
      transactFee: '0.00002',
      feeCurrency: 'btc',
    })
    await until(() => heard.length > 0)
    expect(heard.at(-1)).toMatchObject({
      type: 'market',
      state: 'filled',
      size: '0.01',
      filled: '0.01',
      averagePrice: '48999.5',
      fee: { amount: '0.00002', currency: 'BTC' },
    })
  })

  it('hears of a stop that failed, and nothing of borrowed money', async () => {
    const { net, socket, push, heard } = await listen()
    net.answer(
      '/algo-orders/specific',
      ok2(waitRow({ orderStatus: 'rejected', errMessage: 'No balance' })),
    )
    socket.says({ action: 'req', code: 200, ch: 'auth', data: {} })
    push(ORDERS, {
      eventType: 'creation',
      symbol: 'btcusdt',
      orderId: 60000,
      type: 'buy-limit',
      orderSource: 'super-margin-api',
      orderPrice: '1',
      orderSize: '1',
      orderStatus: 'submitted',
      orderCreateTime: AT,
    })
    push(ORDERS, {
      eventType: 'trigger',
      symbol: 'btcusdt',
      clientOrderId: ID,
      orderSide: 'sell',
      orderStatus: 'rejected',
      errCode: 2002,
      errMessage: 'No balance',
      lastActTime: AT,
    })
    await until(() => heard.length > 0)
    expect(heard).toMatchObject([
      {
        id: ID,
        state: 'refused',
        why: 'Its price came and HTX could not place it: No balance',
      },
    ])
  })

  it('is nothing for a key it does not know', async () => {
    const { socket, states, said } = await listen()
    // The way it said it to a made-up one.
    socket.says({
      action: 'req',
      code: 2002,
      ch: 'auth',
      message: 'auth.fail',
    })
    expect(states.at(-1)).toBe('refused')
    expect(said()).toHaveLength(1)
  })
})
