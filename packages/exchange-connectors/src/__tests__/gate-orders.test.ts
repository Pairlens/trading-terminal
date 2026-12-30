// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Accounts and orders at Gate, for its two kinds of account. Its messages are
 * the ones of its manual with the numbers of each case, and the signatures are
 * made here a second time.
 */
import { createHash, createHmac } from 'node:crypto'
import { afterEach, describe, expect, it } from 'bun:test'
import { createExchange } from '../core/exchange'
import { gate } from '../exchanges/gate'
import { FakeNet, keptList, until } from './pretend'
import type { Exchange } from '../core/exchange'
import type { AccountOrder, Market, Order } from '../types'

const key = { apiKey: 'my-key', secret: 'my-secret' }
const ID = '6d1b345e-2821-40e2-ad83-4ecb18a06876'
/** What it has room for. */
const SHORT = ID.slice(0, 28)
const API = 'https://api.gateio.ws/api/v4'

const btc: Market = {
  id: 'BTC_USDT',
  kind: 'spot',
  base: 'BTC',
  quote: 'USDT',
  open: true,
  price: { step: '0.1' },
  size: { step: '0.000001', min: '0.000001', minWorth: '3' },
  contractSize: 1,
}
/** One book that takes several dollars. */
const dollars: Market = {
  ...btc,
  id: 'BTC_USD',
  quote: 'USD',
  own: { hasSeveralQuotes: true },
}
/** Not every coin has a name in letters of ours. */
const odd: Market = { ...btc, id: '牛来_USDT', base: '牛来' }

let open: Exchange | null = null
afterEach(() => open?.close())

const no = (status: number, label: string, message = 'No') =>
  new Response(JSON.stringify({ label, message }), { status })
const NOT_THERE = () => no(404, 'ORDER_NOT_FOUND')

function start({ paper = false, unified = false, isWebPage = false } = {}) {
  const net = new FakeNet().answer('/unified_mode', {
    mode: unified ? 'multi_currency' : 'classic',
  })
  const exchange = createExchange(gate, {
    network: { ...net.network, isWebPage },
    paper,
    markets: keptList(gate, [btc, dollars, odd], { paper }),
  })
  open = exchange
  const requests = () =>
    net.sent
      .filter(({ url }) => !url.endsWith('/unified_mode'))
      .map(({ method, url, body }) => [
        `${method} ${url.replace(API, '')}`,
        body ? JSON.parse(body) : null,
      ])
  return { net, exchange, requests, account: exchange.connect({ key }) }
}

const row = (more: object = {}) => ({
  id: '1852454420',
  text: `t-${SHORT}`,
  create_time_ms: 1_710_488_334_073.12,
  update_time_ms: 1_710_488_334_074.5,
  status: 'open',
  currency_pair: 'BTC_USDT',
  type: 'limit',
  account: 'spot',
  side: 'buy',
  amount: '0.01',
  price: '50000',
  time_in_force: 'gtc',
  left: '0.01',
  filled_amount: '0',
  filled_total: '0',
  avg_deal_price: '',
  fee: '0',
  fee_currency: 'BTC',
  point_fee: '0',
  gt_fee: '0',
  finish_as: 'open',
  ...more,
})
const stopRow = (more: object = {}) => ({
  id: 1_283_293,
  market: 'BTC_USDT',
  trigger: { price: '45000', rule: '<=', expiration: 2_592_000 },
  put: {
    type: 'market',
    side: 'sell',
    price: '42750',
    amount: '0.01',
    account: 'normal',
    time_in_force: 'ioc',
  },
  status: 'open',
  ctime: 1_710_488_334,
  ...more,
})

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
const stop = { kind: 'stop', price: '45000' } as const
const target = { kind: 'target', price: '60000' } as const

describe('an order at Gate', () => {
  const about = {
    text: `t-${SHORT}`,
    currency_pair: 'BTC_USDT',
    side: 'buy',
    amount: '0.01',
  }
  const cases: Array<[name: string, order: Order, body: object]> = [
    [
      'limit',
      limit,
      { ...about, type: 'limit', price: '50000', time_in_force: 'gtc' },
    ],
    [
      'limit, only as a maker',
      { ...limit, postOnly: true },
      { ...about, type: 'limit', price: '50000', time_in_force: 'poc' },
    ],
    [
      'a purchase at market, for money',
      { ...market, size: { money: '600' } },
      { ...about, type: 'market', amount: '600', time_in_force: 'ioc' },
    ],
    [
      'a purchase at market of so many coins, with the worst price it may have',
      { ...market, worstPrice: '52000' },
      { ...about, type: 'limit', price: '52000', time_in_force: 'ioc' },
    ],
    [
      'a sale at market',
      { ...market, side: 'sell' },
      { ...about, side: 'sell', type: 'market', time_in_force: 'ioc' },
    ],
    [
      'on a book for several dollars, with the one that pays',
      { ...limit, market: dollars },
      {
        ...about,
        currency_pair: 'BTC_USD',
        type: 'limit',
        price: '50000',
        time_in_force: 'gtc',
        trade_quote: 'USD',
      },
    ],
  ]

  for (const [name, order, body] of cases) {
    it(name, async () => {
      const { net, requests, account } = start()
      net.answer('POST', row())
      expect(await account.placeOrder(order)).toMatchObject({
        state: 'accepted',
        id: '1852454420',
      })
      expect(requests()).toEqual([['POST /spot/orders', body]])
    })
  }

  it('for coins at market takes its worst price from the book', async () => {
    const { net, requests, account } = start()
    net
      .answer('/order_book', {
        id: 1,
        update: 1,
        bids: [['49999.9', '1']],
        asks: [['50000.1', '1']],
      })
      .answer(
        'POST',
        row({
          type: 'limit',
          time_in_force: 'ioc',
          status: 'closed',
          left: '0',
          filled_amount: '0.01',
          avg_deal_price: '50000.1',
        }),
      )
    expect(await account.placeOrder(market)).toMatchObject({
      state: 'accepted',
      filled: '0.01',
      averagePrice: '50000.1',
    })
    expect(requests().at(-1)?.[1]).toMatchObject({
      type: 'limit',
      price: '52500',
      time_in_force: 'ioc',
    })
  })

  it('is signed the way its manual says, and carries no mark', async () => {
    const { net, account } = start()
    net.answer('POST', row()).answer('DELETE', row()).answer('GET', [])
    await account.placeOrder(limit)
    await account.pastOrders()
    await account.cancelOrder(odd, '1')
    const signed = (words: Array<string>) =>
      createHmac('sha512', key.secret).update(words.join('\n')).digest('hex')
    const digest = (body: string) =>
      createHash('sha512').update(body).digest('hex')
    const mine = net.sent.filter(({ url }) => !url.includes('unified'))
    expect(mine).toHaveLength(4)
    for (const { method, url, body, headers } of mine) {
      const { pathname, search } = new URL(url)
      const { KEY, SIGN, Timestamp: at, ...rest } = headers
      expect(KEY).toBe('my-key')
      expect(Math.abs(Number(at) - Date.now() / 1000)).toBeLessThan(5)
      expect(SIGN).toBe(
        signed([
          method,
          pathname,
          // The name of a coin the way people write it.
          decodeURIComponent(search.slice(1)),
          digest(body),
          at,
        ]),
      )
      expect(rest).toEqual(body ? { 'Content-Type': 'application/json' } : {})
    }
    expect(net.asked.at(-1)).toEndWith('?currency_pair=%E7%89%9B%E6%9D%A5_USDT')
  })

  it('on paper goes to the test network, and is a real order there', async () => {
    const { net, account } = start({ paper: true })
    net.answer('POST', row())
    expect(await account.placeOrder({ ...limit, mode: 'paper' })).toMatchObject(
      { state: 'accepted' },
    )
    expect(net.asked.at(-1)).toBe(
      'https://api-testnet.gateapi.io/api/v4/spot/orders',
    )
  })

  it('that got lost is looked for by our id, first by itself and then in the list', async () => {
    const { net, exchange } = start()
    const account = exchange.connect({ key })
    net
      .answer('POST', () => {
        throw new TypeError('cut off')
      })
      .answer(`/orders/t-${SHORT}?`, NOT_THERE)
      .answer('status=finished', [
        row({ id: '1', text: 'web' }),
        row({ id: '2', status: 'closed', left: '0', filled_amount: '0.01' }),
      ])
    expect(await account.placeOrder(limit)).toMatchObject({
      state: 'accepted',
      id: '2',
    })
    expect(net.asked.at(-1)).toBe(
      `${API}/spot/orders?status=finished&limit=100&currency_pair=BTC_USDT`,
    )
  }, 20_000)

  it('is asked for by an app and never by a web page', async () => {
    const { account } = start({ isWebPage: true })
    expect(await account.placeOrder(limit)).toMatchObject({
      state: 'refused',
      error: { kind: 'needs-app' },
    })
  })
})

describe('a stop at Gate', () => {
  const put = { side: 'sell', amount: '0.01', account: 'normal' }
  const cases: Array<
    [name: string, order: Order, trigger: object, put: object]
  > = [
    [
      'that sells at market, with a price that means nothing',
      { ...market, side: 'sell', trigger: stop },
      { price: '45000', rule: '<=' },
      { ...put, type: 'market', price: '42750', time_in_force: 'ioc' },
    ],
    [
      'and a target with a price',
      { ...limit, side: 'sell', price: '59000', trigger: target },
      { price: '60000', rule: '>=' },
      { ...put, type: 'limit', price: '59000', time_in_force: 'gtc' },
    ],
    [
      'that buys once the price has risen',
      { ...limit, price: '60500', trigger: { ...stop, price: '60000' } },
      { price: '60000', rule: '>=' },
      {
        ...put,
        side: 'buy',
        type: 'limit',
        price: '60500',
        time_in_force: 'gtc',
      },
    ],
  ]
  for (const [name, order, trigger, what] of cases) {
    it(name, async () => {
      const { net, requests, account } = start()
      net.answer('POST', { id: 1_283_293, id_string: '1283293' })
      expect(await account.placeOrder(order)).toMatchObject({
        state: 'accepted',
        id: '1283293',
      })
      expect(requests()).toEqual([
        [
          'POST /spot/price_orders',
          {
            trigger: { ...trigger, expiration: 30 * 86_400 },
            put: what,
            market: 'BTC_USDT',
          },
        ],
      ])
    })
  }

  it('waits for as long as Gate lets it', async () => {
    const { net, requests, account } = start()
    const tooLong = () =>
      no(400, 'INVALID_PARAM_VALUE', 'trigger.expiration invalid range')
    net.answer('POST', tooLong, tooLong, { id: 7 })
    const order = { ...market, side: 'sell', trigger: stop } as const
    expect(await account.placeOrder(order)).toMatchObject({
      state: 'accepted',
      id: '7',
    })
    const waits = () => requests().map(([, body]) => body.trigger.expiration)
    expect(waits()).toEqual([30, 7, 1].map((days) => days * 86_400))
    // Any other no is one.
    net.answer('POST', no(400, 'BALANCE_NOT_ENOUGH', 'Not enough balance'))
    expect(await account.placeOrder(order)).toMatchObject({
      state: 'refused',
      error: { said: 'BALANCE_NOT_ENOUGH: Not enough balance' },
    })
    expect(waits()).toHaveLength(4)
  })

  it('that buys at market is not one of its orders', async () => {
    const { net, account } = start()
    expect(
      await account.placeOrder({
        ...market,
        trigger: { ...stop, price: '60000' },
      }),
    ).toMatchObject({
      state: 'refused',
      error: {
        message:
          'Gate takes no stop or target that buys at market. Give it a limit price',
      },
    })
    expect(net.sent.filter(({ method }) => method === 'POST')).toEqual([])
  })

  it('that got lost may be there, as it has no id of ours', async () => {
    const { net, requests, account } = start()
    net.answer('POST', () => {
      throw new TypeError('cut off')
    })
    const order = { ...market, side: 'sell', trigger: stop } as const
    expect(await account.placeOrder(order)).toMatchObject({ state: 'unknown' })
    expect(requests()).toHaveLength(1)
  })
})

describe('an account at Gate', () => {
  it('lists what is open on every market, and what waits', async () => {
    const { net, requests, account } = start()
    const borrowed = row({ id: '3', account: 'cross_margin' })
    net
      .answer('/open_orders?limit=100&page=1', [
        {
          currency_pair: 'BTC_USDT',
          total: 101,
          orders: [
            borrowed,
            ...Array.from({ length: 99 }, (__, i) => row({ id: `9${i}` })),
          ],
        },
        { currency_pair: 'BTC_USD', total: 0, orders: [] },
      ])
      .answer('/open_orders?limit=100&page=2', [
        { currency_pair: 'BTC_USDT', total: 101, orders: [row({ id: '4' })] },
      ])
      .answer('/price_orders?status=open&limit=100&offset=0', [stopRow()])
    const all = await account.openOrders()
    expect(all).toHaveLength(101)
    expect(all.find(({ id }) => id === '3')).toBeUndefined()
    expect(all.find(({ id }) => id === '4')).toMatchObject({
      ownId: SHORT,
      side: 'buy',
      type: 'limit',
      price: '50000',
      size: '0.01',
      filled: '0',
      averagePrice: null,
      state: 'open',
      createdAt: 1_710_488_334_073,
      updatedAt: 1_710_488_334_074,
    })
    expect(all.find(({ id }) => id === '1283293')).toMatchObject({
      ownId: null,
      side: 'sell',
      type: 'market',
      price: null,
      trigger: stop,
      size: '0.01',
      state: 'open',
      createdAt: 1_710_488_334_000,
    })
    expect(requests()).toHaveLength(3)
  })

  const ends: Array<[name: string, raw: object, expected: object]> = [
    [
      'that filled',
      {
        status: 'closed',
        left: '0',
        filled_amount: '0.01',
        avg_deal_price: '49900.5',
        fee: '0.00001',
      },
      {
        state: 'filled',
        filled: '0.01',
        averagePrice: '49900.5',
        fee: { amount: '0.00001', currency: 'BTC' },
      },
    ],
    [
      'that cost GT',
      { status: 'closed', left: '0', gt_fee: '0.02' },
      { state: 'filled', fee: { amount: '0.02', currency: 'GT' } },
    ],
    [
      'that was taken back half way',
      { status: 'cancelled', left: '0.004', avg_deal_price: '50000' },
      { state: 'cancelled', filled: '0.006', size: '0.01' },
    ],
    [
      'for money, with a crumb of it left',
      {
        status: 'cancelled',
        type: 'market',
        time_in_force: 'ioc',
        amount: '600',
        left: '0.003',
        price: '0',
        filled_amount: '0.012',
        avg_deal_price: '49999.8',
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
    [
      'for coins at market, which went as another kind',
      { status: 'closed', time_in_force: 'ioc', left: '0' },
      { state: 'filled', type: 'market', price: null },
    ],
  ]
  for (const [name, raw, expected] of ends) {
    it(`tells of an order ${name}`, async () => {
      const { net, account } = start()
      net.answer('/spot/orders/1852454420?', row(raw))
      expect(await account.order(btc, { id: '1852454420' })).toMatchObject(
        expected,
      )
    })
  }

  it('follows a stop to what it became, and says why one is gone', async () => {
    const { net, account } = start()
    net
      .answer('/spot/orders/1283293?', NOT_THERE)
      .answer(
        '/price_orders/1283293',
        stopRow({ status: 'finish', fired_order_id: 55, ftime: 1_710_488_400 }),
      )
      .answer(
        '/spot/orders/55?',
        row({
          id: '55',
          text: 'apiv4',
          type: 'market',
          side: 'sell',
          status: 'closed',
          left: '0',
          avg_deal_price: '44990',
        }),
      )
    expect(await account.order(btc, { id: '1283293' })).toMatchObject({
      id: '1283293',
      trigger: stop,
      type: 'market',
      state: 'filled',
      filled: '0.01',
      averagePrice: '44990',
    })
    net.answer(
      '/price_orders/1283293',
      stopRow({ status: 'expired', fired_order_id: 0, ftime: 1_713_080_334 }),
    )
    expect(await account.order(btc, { id: '1283293' })).toMatchObject({
      state: 'cancelled',
      why: 'It waited for as long as Gate lets an order wait',
    })
    net.answer(
      '/price_orders/1283293',
      stopRow({ status: 'failed', reason: 'Not enough balance' }),
    )
    expect(await account.order(btc, { id: '1283293' })).toMatchObject({
      state: 'cancelled',
      why: 'Not enough balance',
    })
  })

  it('cancels an order where it is', async () => {
    const { net, requests, account } = start()
    net
      .answer('/spot/orders/', NOT_THERE)
      .answer('/price_orders/1283293', stopRow({ status: 'cancelled' }))
    expect(await account.cancelOrder(btc, '1283293')).toMatchObject({
      state: 'cancelled',
    })
    expect(requests().map(([what]) => what)).toEqual([
      'DELETE /spot/orders/1283293?currency_pair=BTC_USDT',
      'DELETE /spot/price_orders/1283293',
    ])
  })

  it('shows its money, wherever its kind of account has it', async () => {
    const first = start()
    first.net.answer('/spot/accounts', [
      { currency: 'USDT', available: '968.8', locked: '31.2' },
      // Known as XNO everywhere else, and in the list of pairs.
      { currency: 'NANO', available: '5', locked: '0' },
    ])
    const money = { currency: 'USDT', total: '1000', available: '968.8' }
    expect(await first.account.balances()).toMatchObject([
      money,
      { currency: 'XNO', total: '5' },
    ])
    const second = start({ unified: true })
    second.net.answer('/unified/accounts', {
      balances: { USDT: { available: '968.8', freeze: '31.2', equity: '1' } },
    })
    expect(await second.account.balances()).toMatchObject([money])
  })

  it('says of a stop which kind of account it is for', async () => {
    const { net, requests, account } = start({ unified: true })
    net.answer('POST /', { id: 7 }).answer('POST', { id: 7 })
    await account.placeOrder({ ...market, side: 'sell', trigger: stop })
    expect(requests()[0][1].put.account).toBe('unified')
  })

  it('goes on with a key that may not say which kind it is', async () => {
    const forbidden = () => no(403, 'FORBIDDEN', 'No permission for unified')
    const asks = async (detail: unknown) => {
      const { net, account } = start()
      net
        .answer('/unified_mode', forbidden)
        .answer('/account/detail', detail)
        .answer('/spot/accounts', [])
        .answer('/unified/accounts', { balances: {} })
      await account.balances()
      return net.asked.at(-1)
    }
    expect(await asks({ user_id: 1, key: { mode: 2 } })).toEndWith(
      '/unified/accounts',
    )
    expect(await asks({ user_id: 1, key: { mode: 1 } })).toEndWith(
      '/spot/accounts',
    )
    expect(await asks(forbidden)).toEndWith('/spot/accounts')
  })

  it('says that a key is wrong', async () => {
    const { net, account } = start()
    net.answer('/unified_mode', no(401, 'INVALID_KEY', 'Invalid key provided'))
    await expect(account.balances()).rejects.toMatchObject({
      kind: 'key',
      said: 'INVALID_KEY: Invalid key provided',
    })
    expect(net.asked).toHaveLength(1)
  })
})

describe('what an account hears', () => {
  async function listen() {
    const { net, account } = start()
    net
      .answer('/open_orders', [])
      .answer('/price_orders?', [])
      .answer('/spot/accounts', [])
      .answer('/spot/orders/1283293?', NOT_THERE)
      .answer('/price_orders/1283293', stopRow())
    const heard: Array<AccountOrder> = []
    const states: Array<string> = []
    account.watchOrders(
      (order) => heard.push(order),
      ({ is }) => states.push(is),
    )
    await until(() => net.sockets.length > 0 && net.socket.sent.length > 1)
    const { socket } = net
    const say = (channel: string, result: unknown) =>
      socket.says({ time_ms: 1, channel, event: 'update', result })
    return { net, socket, heard, states, say }
  }
  const joined = (channel: string) => ({
    channel,
    event: 'subscribe',
    payload: ['!all'],
    result: { status: 'success' },
  })
  const both = ['spot.orders', 'spot.priceorders']

  it('is asked for with a signature on each topic', async () => {
    const { socket, states } = await listen()
    expect(socket.url).toBe('wss://api.gateio.ws/ws/v4/')
    const asked = socket.sent.map((frame) => JSON.parse(frame))
    expect(asked.map(({ channel }) => channel)).toEqual(both)
    for (const { time, channel, event, payload, auth } of asked) {
      expect(payload).toEqual(['!all'])
      expect(auth).toEqual({
        method: 'api_key',
        KEY: 'my-key',
        SIGN: createHmac('sha512', key.secret)
          .update(`channel=${channel}&event=${event}&time=${time}`)
          .digest('hex'),
      })
    }
    expect(states).not.toContain('live')
    socket.says(...both.map(joined))
    expect(states.at(-1)).toBe('live')
  })

  it('tells of an order from its first word to its last', async () => {
    const { socket, heard, say } = await listen()
    socket.says(...both.map(joined))
    const { status: __, filled_amount: ___, ...news } = row()
    say('spot.orders', [{ ...news, event: 'put' }])
    say('spot.orders', [
      { ...news, event: 'update', left: '0.004', avg_deal_price: '50000' },
      { ...news, id: '8', account: 'margin', event: 'put' },
    ])
    say('spot.orders', [
      {
        ...news,
        event: 'finish',
        finish_as: 'filled',
        left: '0',
        avg_deal_price: '49999',
        fee: '0.00001',
      },
    ])
    expect(heard.map(({ id, state, filled }) => [id, state, filled])).toEqual([
      ['1852454420', 'open', '0'],
      ['1852454420', 'open', '0.006'],
      ['1852454420', 'filled', '0.01'],
    ])
    expect(heard.at(-1)).toMatchObject({
      ownId: SHORT,
      averagePrice: '49999',
      fee: { amount: '0.00001', currency: 'BTC' },
    })
  })

  it('asks how many coins a purchase for money got', async () => {
    const { net, socket, heard, say } = await listen()
    socket.says(...both.map(joined))
    const bought = {
      type: 'market',
      time_in_force: 'ioc',
      amount: '600',
      left: '0.003',
      price: '0',
      avg_deal_price: '49999.8',
    }
    net.answer(
      '/spot/orders/1852454420?',
      row({ ...bought, status: 'cancelled', filled_amount: '0.012' }),
    )
    const { status: __, filled_amount: ___, ...news } = row(bought)
    say('spot.orders', [{ ...news, event: 'finish', finish_as: 'ioc' }])
    await until(() => heard.length > 0)
    expect(heard).toMatchObject([
      { state: 'filled', size: '0.012', filled: '0.012', type: 'market' },
    ])
  })

  it('follows a stop past its trigger, whoever says it first', async () => {
    const { socket, heard, say } = await listen()
    socket.says(...both.map(joined))
    const word = {
      market: 'BTC_USDT',
      uid: '1',
      id: '1283293',
      reason: '',
      err_msg: '',
      fired_order_id: '0',
      trigger_price: '45000',
      trigger_rule: '<=',
      price: '42750',
      amount: '0.01',
      order_type: 'limit',
      side: 'sell',
      ctime: 1_710_488_334_000,
      ftime: 0,
    }
    say('spot.priceorders', word)
    // Whether it sells at market is in no message, so it asks.
    await until(() => heard.length > 0)
    expect(heard[0]).toMatchObject({
      id: '1283293',
      type: 'market',
      trigger: stop,
      state: 'open',
    })
    const {
      status: __,
      filled_amount: ___,
      ...news
    } = row({
      id: '55',
      text: 'apiv4',
      type: 'market',
      time_in_force: 'ioc',
      side: 'sell',
      left: '0',
      avg_deal_price: '44990',
      event: 'finish',
      finish_as: 'filled',
    })
    say('spot.orders', [news])
    say('spot.priceorders', {
      ...word,
      fired_order_id: '55',
      ftime: 1_710_488_400_000,
    })
    await until(() => heard.length > 1)
    expect(heard).toHaveLength(2)
    expect(heard[1]).toMatchObject({
      id: '1283293',
      trigger: stop,
      state: 'filled',
      averagePrice: '44990',
    })
  })

  it('says that its key may not listen', async () => {
    const { socket, states } = await listen()
    socket.says(
      ...both.map((channel) => ({
        ...joined(channel),
        result: { status: 'fail' },
        error: { code: 4, message: 'INVALID_KEY: Invalid key provided' },
      })),
    )
    expect(states.at(-1)).toBe('refused')
  })
})
