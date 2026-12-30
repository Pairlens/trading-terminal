// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Accounts and orders at Upbit. Its messages are the ones of its manual with the
 * numbers of each case, and the signatures are made here a second time.
 */
import { createHash, createHmac } from 'node:crypto'
import { afterEach, describe, expect, it } from 'bun:test'
import { createExchange } from '../core/exchange'
import { upbit } from '../exchanges/upbit'
import { FakeNet, keptList, until } from './pretend'
import type { Exchange } from '../core/exchange'
import type { AccountOrder, Market, Order } from '../types'

const key = { apiKey: 'my-key', secret: 'my-secret' }
const ID = '6d1b345e-2821-40e2-ad83-4ecb18a06876'
const HOST = 'https://api.upbit.co.id/v1'

const btc: Market = {
  id: 'USDT-BTC',
  kind: 'spot',
  base: 'BTC',
  quote: 'USDT',
  open: true,
  price: { step: '0.01' },
  size: { step: '0.00000001', minWorth: '0.5' },
  contractSize: 1,
}

let open: Exchange | null = null
afterEach(() => open?.close())

const no = (name: string | number, message = 'No.', status = 400) =>
  new Response(JSON.stringify({ error: { name, message } }), { status })

function start({ paper = false } = {}) {
  const net = new FakeNet().answer('/orderbook', [
    {
      timestamp: 1,
      orderbook_units: [
        { ask_price: 50001, ask_size: 1, bid_price: 49999, bid_size: 1 },
      ],
    },
  ])
  const exchange = createExchange(upbit, {
    network: net.network,
    paper,
    markets: keptList(upbit, [btc], { paper }),
  })
  open = exchange
  const requests = () =>
    net.sent
      .filter(({ url }) => !url.includes('/orderbook'))
      .map(({ method, url, body }) => [
        `${method} ${url.replace(HOST, '')}`,
        ...(body ? [JSON.parse(body)] : []),
      ])
  return { net, exchange, requests, account: exchange.connect({ key }) }
}

const row = (more: object = {}) => ({
  market: 'USDT-BTC',
  uuid: 'o-1',
  side: 'bid',
  ord_type: 'limit',
  price: '50000.00',
  state: 'wait',
  created_at: '2026-12-30T09:00:00+07:00',
  volume: '0.01000000',
  remaining_volume: '0.01000000',
  executed_volume: '0.00000000',
  reserved_fee: '1.25',
  remaining_fee: '1.25',
  paid_fee: '0.00000000',
  locked: '501.25',
  prevented_volume: '0',
  prevented_locked: '0',
  trades_count: 0,
  identifier: ID,
  ...more,
})
const traded = (volume: string, funds: string, created_at: string) => ({
  market: 'USDT-BTC',
  uuid: `t-${created_at}`,
  price: '49990.00',
  volume,
  funds,
  trend: 'up',
  created_at,
  side: 'bid',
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

describe('an order at Upbit', () => {
  const about = { market: 'USDT-BTC', side: 'bid' }
  const cases: Array<[name: string, order: Order, sent: object]> = [
    [
      'limit',
      limit,
      { ...about, ord_type: 'limit', volume: '0.01', price: '50000' },
    ],
    [
      'limit, only as a maker',
      { ...limit, postOnly: true },
      {
        ...about,
        ord_type: 'limit',
        volume: '0.01',
        price: '50000',
        time_in_force: 'post_only',
      },
    ],
    [
      'a purchase at market, for money',
      { ...market, size: { money: '600' } },
      { ...about, ord_type: 'price', price: '600' },
    ],
    [
      'a sale at market',
      { ...market, side: 'sell' },
      { ...about, side: 'ask', ord_type: 'market', volume: '0.01' },
    ],
    [
      'a purchase at market of so many coins, with the worst price it may have',
      market,
      {
        ...about,
        ord_type: 'limit',
        volume: '0.01',
        price: '52500',
        time_in_force: 'ioc',
      },
    ],
  ]

  for (const [name, order, sent] of cases) {
    it(`leaves as it was asked for: ${name}`, async () => {
      const { net, account, requests } = start()
      net.answer('POST', row())
      expect(await account.placeOrder(order)).toMatchObject({
        state: 'accepted',
        id: 'o-1',
      })
      expect(requests()).toEqual([
        ['POST /orders', { ...sent, identifier: ID }],
      ])
    })

    it(`is only looked over on paper: ${name}`, async () => {
      const { net, account, requests } = start({ paper: true })
      net.answer('POST', row())
      const answer = await account.placeOrder({ ...order, mode: 'paper' })
      expect(answer).toEqual({ state: 'checked' })
      expect(requests()).toEqual([['POST /orders/test', sent]])
    })
  }

  it('is signed with what is in it, each time anew', async () => {
    const { net, account } = start()
    net.answer('POST', row()).answer('/orders/open', [])
    await account.placeOrder(limit)
    await account.placeOrder(limit)
    await account.openOrders()
    const said = [
      ...Array(2).fill(
        `market=USDT-BTC&side=bid&volume=0.01&price=50000&ord_type=limit&identifier=${ID}`,
      ),
      'states[]=wait&states[]=watch&limit=100&page=1',
    ]
    const nonces = net.sent.map(({ headers, body }, at) => {
      const { Authorization, ...others } = headers
      // Nothing else goes along, no mark of anybody.
      expect(others).toEqual(body ? { 'Content-Type': 'application/json' } : {})
      const [head, claims, seal] = Authorization.replace(/^Bearer /, '').split(
        '.',
      )
      const part = (text: string) =>
        JSON.parse(Buffer.from(text, 'base64url').toString())
      expect(part(head)).toEqual({ alg: 'HS512', typ: 'JWT' })
      expect(seal).toBe(
        createHmac('sha512', key.secret)
          .update(`${head}.${claims}`)
          .digest('base64url'),
      )
      const { nonce, ...rest } = part(claims)
      expect(rest).toEqual({
        access_key: 'my-key',
        query_hash: createHash('sha512').update(said[at]).digest('hex'),
        query_hash_alg: 'SHA512',
      })
      return nonce
    })
    expect(new Set(nonces).size).toBe(3)
    for (const nonce of nonces) {
      expect(nonce).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      )
    }
  })

  it('goes nowhere when Upbit would not do what it says', async () => {
    const { net, account } = start()
    const trigger = { kind: 'stop', price: '45000' } as const
    const orders: Array<[object, string]> = [
      [{ ...market, side: 'sell', trigger }, 'takes no stop or target'],
      [{ ...market, side: 'sell', size: { money: '100' } }, 'money'],
      [{ ...limit, size: { money: '100' } }, 'money'],
      [{ ...limit, exits: { stop: '45000' } }, 'no stop or target along'],
      [{ ...limit, reduceOnly: true }, 'spot has none'],
      [{ ...limit, price: '50000.001' }, '50000 would'],
      [{ ...limit, mode: 'paper' }, 'paper'],
    ]
    for (const [order, words] of orders) {
      const answer = await account.placeOrder(order as Order)
      if (answer.state !== 'refused') throw new Error(answer.state)
      expect(answer.error.message).toContain(words)
    }
    expect(net.sent).toEqual([])
  })

  it('that Upbit says no to is refused, in its words', async () => {
    const said: Array<[Response, object]> = [
      [
        no('insufficient_funds_bid', 'Insufficient balance.'),
        {
          kind: 'refused',
          said: 'Insufficient balance. (insufficient_funds_bid)',
        },
      ],
      [no('invalid_access_key', 'Wrong key.', 401), { kind: 'key' }],
      [no('jwt_verification', 'Wrong signature.', 401), { kind: 'key' }],
      [no('no_authorization_ip', 'Not from here.', 401), { kind: 'key' }],
      [no('out_of_scope', 'Not with this one.', 403), { kind: 'key' }],
      [no(404, 'Code not found', 404), { kind: 'unlisted' }],
    ]
    for (const [answer, error] of said) {
      const { net, account } = start()
      net.answer('POST', answer)
      expect(await account.placeOrder(limit)).toMatchObject({
        state: 'refused',
        error,
      })
      expect(net.sent).toHaveLength(1)
    }
  })

  it('whose answer got lost is looked up by our id', async () => {
    const { net, account } = start()
    net.answer(`/order?identifier=${ID}`, row()).answer('POST', () => {
      throw new TypeError('gone')
    })
    expect(await account.placeOrder(limit)).toMatchObject({
      state: 'accepted',
      id: 'o-1',
    })
  })
})

describe('an account at Upbit', () => {
  const HALF = row({
    uuid: 'half',
    executed_volume: '0.00400000',
    paid_fee: '0.4999',
    trades_count: 2,
  })
  const HALVES = [
    traded('0.00100000', '49.98000', '2026-12-30T02:00:03'),
    traded('0.00300000', '149.94600', '2026-12-30T02:00:04+00:00'),
  ]

  it('lists what is open, page after page, and what each has filled at', async () => {
    const { net, account, requests } = start()
    const full = Array.from({ length: 99 }, (_none, at) =>
      row({ uuid: `o-${at}` }),
    )
    net
      .answer('page=1', [HALF, ...full])
      .answer('page=2', [row({ uuid: 'last', state: 'watch' })])
      .answer('/order?uuid=half', { ...HALF, trades: HALVES })
    const orders = await account.openOrders()
    expect(requests()).toEqual([
      ['GET /orders/open?states[]=wait&states[]=watch&limit=100&page=1'],
      ['GET /orders/open?states[]=wait&states[]=watch&limit=100&page=2'],
      ['GET /order?uuid=half'],
    ])
    expect(orders).toHaveLength(101)
    expect(orders.find(({ id }) => id === 'half')).toMatchObject({
      ownId: ID,
      market: btc,
      side: 'buy',
      type: 'limit',
      price: '50000',
      size: '0.01',
      filled: '0.004',
      averagePrice: '49981.5',
      fee: { amount: '0.4999', currency: 'USDT' },
      state: 'open',
      createdAt: Date.UTC(2026, 11, 30, 2),
      updatedAt: Date.UTC(2026, 11, 30, 2, 0, 4),
    })
  })

  it('tells what is over, and how it ended', async () => {
    const over = (uuid: string, more: object, trades: Array<object> = []) => {
      const order = row({ uuid, trades_count: trades.length, ...more })
      return { order, one: { ...order, trades } }
    }
    const all = [
      over('filled', { state: 'done', executed_volume: '0.01' }, [
        traded('0.01', '499.9', '2026-12-30T02:00:03'),
      ]),
      over('taken back', { state: 'cancel' }),
      // What is left of the money buys nothing any more.
      over(
        'for money',
        {
          ord_type: 'price',
          price: '600',
          volume: null,
          state: 'cancel',
          executed_volume: '0.01199',
        },
        [traded('0.01199', '599.4', '2026-12-30T02:00:03')],
      ),
      over('for nothing', {
        ord_type: 'price',
        price: '600',
        volume: null,
        state: 'cancel',
      }),
      over(
        'ours at market',
        {
          price: '52500',
          time_in_force: 'ioc',
          state: 'cancel',
          executed_volume: '0.004',
        },
        [traded('0.004', '200', '2026-12-30T02:00:03')],
      ),
    ]
    const { net, account } = start()
    net.answer(
      '/orders/closed',
      all.map(({ order }) => order),
    )
    for (const { order, one } of all) {
      net.answer(`/order?uuid=${order.uuid}`, one)
    }
    const orders = await account.pastOrders()
    const found = Object.fromEntries(
      orders.map(({ id, type, state, price, size, filled, averagePrice }) => [
        id,
        [type, state, price, size, filled, averagePrice],
      ]),
    )
    expect(found).toEqual({
      filled: ['limit', 'filled', '50000', '0.01', '0.01', '49990'],
      'taken back': ['limit', 'cancelled', '50000', '0.01', '0', null],
      'for money': [
        'market',
        'filled',
        null,
        '0.01199',
        '0.01199',
        '49991.659716430358',
      ],
      'for nothing': ['market', 'cancelled', null, '0', '0', null],
      'ours at market': ['market', 'cancelled', null, '0.01', '0.004', '50000'],
    })
  })

  it('has one order by its number, or none', async () => {
    const { net, account } = start()
    net
      .answer('uuid=o-1', row())
      .answer('uuid=o-9', no('order_not_found', 'No such order.', 404))
      .answer('uuid=o-8', no(404, 'Not found', 404))
    expect(await account.order(btc, { id: 'o-1' })).toMatchObject({ id: 'o-1' })
    expect(await account.order(btc, { id: 'o-9' })).toBeNull()
    expect(await account.order(btc, { id: 'o-8' })).toBeNull()
  })

  it('takes an order back, and says when there is none', async () => {
    const { net, account, requests } = start()
    net
      .answer('DELETE', row(), no('order_not_found', 'No such order.', 404))
      .answer('GET', no('order_not_found', 'No such order.', 404))
    expect(await account.cancelOrder(btc, 'o-1')).toEqual({
      state: 'cancelled',
    })
    expect(requests()).toEqual([['DELETE /order?uuid=o-1']])
    expect(await account.cancelOrder(btc, 'o-1')).toMatchObject({
      state: 'refused',
      error: { kind: 'gone' },
    })
  })

  it('has its money under the names everybody else has for it', async () => {
    const { net, account } = start()
    const money = (currency: string, balance: string, locked = '0.0') => ({
      currency,
      balance,
      locked,
      avg_buy_price: '0',
      avg_buy_price_modified: false,
      unit_currency: 'USDT',
    })
    net.answer('/accounts', [
      money('USDT', '1000000.0', '20.5'),
      money('MEME2', '2.0'),
      money('SOL', '0.0'),
    ])
    expect(await account.balances()).toEqual([
      { currency: 'USDT', total: '1000020.5', available: '1000000' },
      { currency: 'MEME', total: '2', available: '2' },
    ])
  })

  it('says what a key may not do', async () => {
    const { net, account, requests } = start()
    net.answer(
      'POST',
      no('insufficient_funds_bid'),
      no('out_of_scope', 'Not with this one.', 403),
      no('invalid_access_key', 'Wrong key.', 401),
    )
    expect(await account.check()).toBeNull()
    // It never places one to find out.
    expect(requests().map(([to]) => to)).toEqual(['POST /orders/test'])
    expect(await account.check()).toContain('may not place orders')
    await expect(account.check()).rejects.toMatchObject({ kind: 'key' })
  })

  it('is asked how its orders are, as Upbit only tells programs', async () => {
    const { net, account } = start()
    net
      .answer('/orders/open', [])
      .answer('POST', row())
      .answer('/order?uuid=o-1', {
        ...row({ state: 'done', executed_volume: '0.01', trades_count: 1 }),
        trades: [traded('0.01', '499.9', '2026-12-30T02:00:03')],
      })
    const heard: Array<AccountOrder> = []
    const states: Array<string> = []
    account.watchOrders(
      (order) => heard.push(order),
      ({ is }) => states.push(is),
    )
    await until(() => states.includes('live'))
    await account.placeOrder(limit)
    await until(() => heard.some(({ state }) => state === 'filled'))
    expect(heard.at(-1)).toMatchObject({
      id: 'o-1',
      state: 'filled',
      filled: '0.01',
      averagePrice: '49990',
    })
    expect(net.sockets).toEqual([])
  })
})
