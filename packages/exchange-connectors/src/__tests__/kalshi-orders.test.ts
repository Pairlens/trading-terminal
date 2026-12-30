// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Accounts and orders at Kalshi. Its messages are the ones of its manual with
 * the numbers of each case. The keys are made up here, and what they sign is
 * checked by the cryptography that comes with Node, which is not ours.
 */
import {
  constants,
  createPublicKey,
  generateKeyPairSync,
  verify,
} from 'node:crypto'
import { afterEach, describe, expect, it } from 'bun:test'
import { createExchange } from '../core/exchange'
import { kalshi } from '../exchanges/kalshi'
import reads from './frames/kalshi-reads.json'
import { FakeNet, until } from './pretend'
import type { Exchange } from '../core/exchange'
import type { AccountOrder, Order } from '../types'

const ID = '6d1b345e-2821-40e2-ad83-4ecb18a06876'
const KEY_ID = 'a952bcbe-ec3b-4b5b-b8f9-11dae589608c'
const READS = 'https://external-api-read.kalshi.com/trade-api/v2'
const WRITES = 'https://external-api.kalshi.com/trade-api/v2'
const [FED] = reads.markets.markets
const YES = { outcome: FED.ticker }
const NO = { outcome: `${FED.ticker}-NO` }

const ed = generateKeyPairSync('ed25519')
const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 })
const pem = (key: typeof ed.privateKey, type: 'pkcs8' | 'pkcs1' = 'pkcs8') =>
  key.export({ type: type, format: 'pem' }) as string
const secret = pem(ed.privateKey)

let open: Exchange | null = null
afterEach(() => open?.close())

function start({ paper = false, key = secret } = {}) {
  const net = new FakeNet()
    .answer(`/markets/${FED.ticker}`, { market: FED })
    .answer('/markets/', () => no(404, 'not_found', 'not found'))
  const exchange = createExchange(kalshi, { network: net.network, paper })
  open = exchange
  const account = exchange.connect({ key: { apiKey: KEY_ID, secret: key } })
  const requests = () =>
    net.sent
      .filter(({ headers }) => 'KALSHI-ACCESS-KEY' in headers)
      .map(({ method, url, body }) => [
        `${method} ${url}`,
        ...(body ? [JSON.parse(body)] : []),
      ])
  return { net, exchange, account, requests }
}

const no = (status: number, code: string, message: string, details?: string) =>
  new Response(JSON.stringify({ error: { code, message, details } }), {
    status,
  })

const taken = {
  order_id: 'o-1',
  client_order_id: `${ID}:yes`,
  fill_count: '0.00',
  remaining_count: '10.00',
  ts_ms: 1798618560000,
}

const limit = {
  id: ID,
  mode: 'live',
  market: YES,
  side: 'buy',
  type: 'limit',
  price: '0.63',
  size: { contracts: '10' },
} as const satisfies Order

const raw = {
  order_id: 'o-1',
  user_id: 'u-1',
  client_order_id: `${ID}:yes`,
  ticker: FED.ticker,
  outcome_side: 'yes',
  book_side: 'bid',
  type: 'limit',
  status: 'resting',
  yes_price_dollars: '0.6300',
  no_price_dollars: '0.3700',
  fill_count_fp: '0.00',
  remaining_count_fp: '10.00',
  initial_count_fp: '10.00',
  taker_fill_cost_dollars: '0.000000',
  maker_fill_cost_dollars: '0.000000',
  taker_fees_dollars: '0.000000',
  maker_fees_dollars: '0.000000',
  created_time: '2026-12-30T08:00:00Z',
  last_update_time: '2026-12-30T08:01:00Z',
}
const fill = {
  fill_id: 'f-1',
  trade_id: 'f-1',
  order_id: 'o-1',
  ticker: FED.ticker,
  outcome_side: 'yes',
  book_side: 'bid',
  count_fp: '4.00',
  yes_price_dollars: '0.6200',
  no_price_dollars: '0.3800',
  is_taker: true,
  fee_cost: '0.070000',
  created_time: '2026-12-30T08:01:00Z',
}

describe('An order for Kalshi', () => {
  const cases: Array<[string, Partial<Order>, string, string, string]> = [
    ['buys a Yes', {}, 'bid', '0.63', 'yes'],
    ['sells a Yes', { side: 'sell' }, 'ask', '0.63', 'yes'],
    ['buys a No, which sells a Yes', { market: NO }, 'ask', '0.37', 'no'],
    [
      'sells a No, which buys a Yes',
      { market: NO, side: 'sell' },
      'bid',
      '0.37',
      'no',
    ],
  ]
  for (const [name, more, side, price, mark] of cases) {
    it(name, async () => {
      const { net, account, requests } = start()
      net.answer('POST ', taken)
      const answer = await account.placeOrder({ ...limit, ...more })
      expect(answer).toMatchObject({ state: 'accepted', id: 'o-1' })
      expect(requests()).toEqual([
        [
          `POST ${WRITES}/portfolio/events/orders`,
          {
            ticker: FED.ticker,
            client_order_id: `${ID}:${mark}`,
            side,
            count: '10',
            price,
            time_in_force: 'good_till_canceled',
            self_trade_prevention_type: 'taker_at_cross',
          },
        ],
      ])
    })
  }

  it('may only wait in the book', async () => {
    const { net, account, requests } = start()
    net.answer('POST ', taken)
    await account.placeOrder({ ...limit, postOnly: true })
    expect(requests()[0][1]).toMatchObject({ post_only: true })
  })

  it('says what it filled at, for the answer it was about', async () => {
    const { net, account } = start()
    net.answer('POST ', {
      ...taken,
      fill_count: '4.00',
      average_fill_price: '0.6250',
    })
    expect(await account.placeOrder(limit)).toMatchObject({
      filled: '4',
      averagePrice: '0.625',
    })
    expect(
      await account.placeOrder({ ...limit, market: NO, price: '0.4' }),
    ).toMatchObject({ filled: '4', averagePrice: '0.375' })
  })

  it('never leaves when Kalshi would not take it', async () => {
    const { net, account, requests } = start()
    const { price: _, ...rest } = limit
    const wrong: Array<[Order, RegExp]> = [
      [{ ...rest, type: 'market' }, /limit orders only/],
      [{ ...limit, trigger: { kind: 'stop', price: '0.5' } }, /trigger|stop/i],
      [{ ...limit, price: '0.635' }, /0\.63|0\.64/],
      [{ ...limit, price: '1' }, /below 1/],
      [{ ...limit, reduceOnly: true }, /outcome/],
      [{ ...limit, leverage: 2 }, /outcome/],
      [{ ...limit, size: { money: '10' } }, /money/],
      [{ ...limit, size: { contracts: '1.005' } }, /1\.0|1\.01/],
    ]
    for (const [order, words] of wrong) {
      const answer = await account.placeOrder(order)
      if (answer.state !== 'refused') throw new Error(JSON.stringify(order))
      expect(answer.error.message).toMatch(words)
    }
    expect(requests()).toEqual([])
    expect(net.asked).toHaveLength(1)
  })

  it('goes to the practice site on paper', async () => {
    const { net, account, requests } = start({ paper: true })
    net.answer('POST ', taken)
    await account.placeOrder({ ...limit, mode: 'paper' })
    expect(requests()[0][0]).toBe(
      'POST https://external-api.demo.kalshi.co/trade-api/v2/portfolio/events/orders',
    )
    expect(net.asked[0]).toStartWith(
      'https://external-api-read.demo.kalshi.co/trade-api/v2/markets/',
    )
  })

  it('that is refused says why', async () => {
    const { net, account } = start()
    const why: Array<[Response, string, string | RegExp]> = [
      [
        no(400, 'invalid_order', 'invalid order', 'post only cross'),
        'refused',
        'post only cross',
      ],
      [
        no(404, 'insufficient_shard_balance', 'insufficient'),
        'refused',
        /exchange-indexes/,
      ],
      [no(404, 'market_not_found', 'market not found'), 'unlisted', /market/],
      [
        no(403, 'insufficient_scope:_write::trade_required', ''),
        'key',
        /"write"/,
      ],
      [
        no(403, 'Trading_on_this_market_is_not_available_in_your_region', ''),
        'region',
        'Trading on this market is not available in your region',
      ],
      [
        no(401, 'authentication_error', 'We could not', 'NOT_FOUND'),
        'key',
        /no key with this ID/,
      ],
      [no(409, 'market_inactive', 'inactive'), 'refused', /takes no orders/],
      [
        new Response(
          JSON.stringify({ code: 'bad_request', message: 'bad request' }),
          { status: 400 },
        ),
        'refused',
        'bad request',
      ],
    ]
    for (const [answer, kind, said] of why) {
      net.answer('POST ', answer)
      const refused = await account.placeOrder(limit)
      if (refused.state !== 'refused') throw new Error(refused.state)
      expect(refused.error.kind as string).toBe(kind)
      expect(refused.error.said).toMatch(said)
    }
  })
})

describe('An order whose answer got lost', () => {
  const lookFor = async (listed: Array<object>, answer: () => unknown) => {
    const net = new FakeNet()
      .answer('POST ', answer)
      .answer('/portfolio/orders?', { orders: listed, cursor: '' })
      .answer('/portfolio/fills', { fills: [fill], cursor: '' })
      .answer('/markets/', { market: FED })
    const exchange = createExchange(kalshi, { network: net.network })
    open = exchange
    const account = exchange.connect({ key: { apiKey: KEY_ID, secret } })
    return { net, answer: await account.placeOrder(limit) }
  }
  const timedOut = () => no(504, 'context_deadline_exceeded', 'timeout')

  it('is found by our id', async () => {
    const other = { ...raw, order_id: 'o-9', client_order_id: 'somebody' }
    const { net, answer } = await lookFor(
      [other, { ...raw, fill_count_fp: '4.00' }],
      timedOut,
    )
    expect(answer).toMatchObject({
      state: 'accepted',
      id: 'o-1',
      filled: '4',
      averagePrice: '0.62',
    })
    expect(net.asked).toContain(
      `${READS}/portfolio/orders?ticker=${FED.ticker}&limit=200`,
    )
    expect(net.asked.at(-1)).toBe(`${READS}/portfolio/fills?order_id=o-1`)
  })

  it('may be there though the list does not know it yet', () => {
    // What that means is tested with the core.
    expect(kalshi.account?.tellsLate).toBe(true)
  })

  it('is the same when Kalshi has seen our id before', async () => {
    const twice = () => no(409, 'order_already_exists', 'already exists')
    expect((await lookFor([raw], twice)).answer.state).toBe('accepted')
  })
})

describe('Cancelling at Kalshi', () => {
  it('names the question, or it looks in the wrong place', async () => {
    const { net, account, requests } = start()
    net.answer('DELETE ', { order_id: 'o-1', reduced_by: '10.00' })
    expect(await account.cancelOrder(NO, 'o-1')).toEqual({ state: 'cancelled' })
    expect(requests()).toEqual([
      [
        `DELETE ${WRITES}/portfolio/events/orders/o-1?market_ticker=${FED.ticker}`,
      ],
    ])
  })

  it('says when the order is over already', async () => {
    const { net, account } = start()
    net
      .answer('DELETE ', no(404, 'not_found', 'not found'))
      .answer('/portfolio/orders/o-1', {
        order: { ...raw, status: 'executed' },
      })
      .answer('/portfolio/fills', { fills: [], cursor: '' })
    expect(await account.cancelOrder(YES, 'o-1')).toMatchObject({
      state: 'refused',
      error: { kind: 'gone' },
    })
  })
})

describe('A Kalshi account', () => {
  it('tells of an order the way it was asked for', async () => {
    const { net, account } = start()
    const legacy = { side: 'no', action: 'buy', client_order_id: '' }
    const ask = { book_side: 'ask', outcome_side: 'no' }
    net.answer('status=resting', {
      orders: [
        { ...raw, order_id: 'a', fill_count_fp: '4.00' },
        // We sold a Yes, and the same order again as a No that was bought.
        { ...raw, ...ask, order_id: 'b' },
        { ...raw, ...ask, order_id: 'c', client_order_id: `${ID}:no` },
        { ...raw, order_id: 'd', client_order_id: `${ID}:no` },
        // Placed elsewhere: while it still says so, and when it does not.
        { ...raw, ...ask, ...legacy, order_id: 'e' },
        {
          ...raw,
          ...ask,
          ...legacy,
          action: 'sell',
          side: 'yes',
          order_id: 'f',
        },
        { ...raw, ...ask, client_order_id: '', order_id: 'g' },
      ],
      cursor: '',
    })
    net.answer('/portfolio/fills', {
      fills: [
        { ...fill, order_id: 'a', count_fp: '1.00', yes_price_dollars: '0.60' },
        { ...fill, order_id: 'a', fill_id: 'f-2', count_fp: '3.00' },
      ],
      cursor: '',
    })
    const all = await account.openOrders()
    const of = (id: string) => {
      const found = all.find((each) => each.id === id)
      return [found?.side, found?.market.outcome?.label, found?.price]
    }
    expect(all).toHaveLength(7)
    expect(of('a')).toEqual(['buy', 'Yes', '0.63'])
    expect(of('b')).toEqual(['sell', 'Yes', '0.63'])
    expect(of('c')).toEqual(['buy', 'No', '0.37'])
    expect(of('d')).toEqual(['sell', 'No', '0.37'])
    expect(of('e')).toEqual(['buy', 'No', '0.37'])
    expect(of('f')).toEqual(['sell', 'Yes', '0.63'])
    expect(of('g')).toEqual(['buy', 'No', '0.37'])
    expect(all.find(({ id }) => id === 'a')).toMatchObject({
      ownId: ID,
      type: 'limit',
      size: '10',
      filled: '4',
      averagePrice: '0.615',
      fee: { amount: '0', currency: 'USD' },
      state: 'open',
      createdAt: Date.parse(raw.created_time),
      updatedAt: Date.parse(raw.last_update_time),
    })
    // Questions nobody knows by a list are looked up, each of them once.
    expect(net.asked.filter((url) => url.includes('/markets/'))).toHaveLength(1)
  })

  it('has its last orders, filled and cancelled', async () => {
    const { net, account } = start()
    net
      .answer('status=executed', {
        orders: [
          {
            ...raw,
            status: 'executed',
            fill_count_fp: '10.00',
            taker_fees_dollars: '0.170000',
            maker_fees_dollars: '0.010000',
          },
        ],
        cursor: 'more',
      })
      .answer('status=canceled', {
        orders: [{ ...raw, order_id: 'o-2', status: 'canceled' }],
        cursor: '',
      })
      .answer('/portfolio/fills', {
        fills: [{ ...fill, count_fp: '10.00' }],
        cursor: '',
      })
    const all = await account.pastOrders()
    expect(all).toHaveLength(2)
    expect(all.find(({ id }) => id === 'o-1')).toMatchObject({
      state: 'filled',
      averagePrice: '0.62',
      fee: { amount: '0.18', currency: 'USD' },
    })
    expect(all.find(({ id }) => id === 'o-2')).toMatchObject({
      state: 'cancelled',
      fee: null,
    })
  })

  it('has money and positions', async () => {
    const { net, account } = start()
    net
      .answer('/portfolio/balance', {
        balance: 12345,
        balance_dollars: '123.4567',
        portfolio_value: 0,
        updated_ts: 1798618560,
      })
      .answer('cursor=next', {
        market_positions: [
          {
            ticker: FED.ticker,
            position_fp: '-10.00',
            market_exposure_dollars: '3.700000',
          },
        ],
        event_positions: [],
        cursor: '',
      })
      .answer('/portfolio/positions', {
        market_positions: [
          {
            ticker: 'GONE',
            position_fp: '0.00',
            market_exposure_dollars: '0.000000',
          },
        ],
        event_positions: [],
        cursor: 'next',
      })
    expect(await account.balances()).toEqual([
      { currency: 'USD', total: '123.4567', available: '123.4567' },
    ])
    const [position] = await account.positions()
    expect(position).toMatchObject({
      market: { id: NO.outcome, outcome: { label: 'No' } },
      side: 'long',
      size: 10,
      entry: 0.37,
      margin: 3.7,
    })
  })

  it('hears of its orders by asking for them', async () => {
    const net = new FakeNet()
      .answer('/portfolio/orders/o-1', {
        order: { ...raw, status: 'executed', fill_count_fp: '10.00' },
      })
      .answer(
        'status=resting',
        { orders: [raw], cursor: '' },
        { orders: [], cursor: '' },
      )
      .answer('/portfolio/fills', {
        fills: [{ ...fill, count_fp: '10.00' }],
        cursor: '',
      })
      .answer('/markets/', { market: FED })
    const account_ = { ...kalshi.account!, asksEveryMs: 5 }
    const exchange = createExchange(
      { ...kalshi, account: account_ },
      { network: net.network },
    )
    open = exchange
    const account = exchange.connect({ key: { apiKey: KEY_ID, secret } })
    const heard: Array<AccountOrder> = []
    account.watchOrders((order) => heard.push(order))
    await until(() => heard.some(({ state }) => state === 'filled'))
    expect(heard).toHaveLength(1)
    expect(heard[0]).toMatchObject({ averagePrice: '0.62' })
    expect(net.sockets).toBeEmpty()
  })
})

describe('A Kalshi key', () => {
  const signedBy = async (key: string, open_: typeof ed.publicKey) => {
    const { net, account } = start({ key })
    net.answer('/portfolio/positions', {
      market_positions: [],
      cursor: '',
    })
    await account.positions()
    const [{ url, method, headers }] = net.sent
    const at = headers['KALSHI-ACCESS-TIMESTAMP']
    expect(headers['KALSHI-ACCESS-KEY']).toBe(KEY_ID)
    expect(Math.abs(Date.now() - Number(at))).toBeLessThan(5_000)
    // The path and not what is asked behind it.
    const said = Buffer.from(`${at}${method}${new URL(url).pathname}`)
    const signature = Buffer.from(headers['KALSHI-ACCESS-SIGNATURE'], 'base64')
    return open_.asymmetricKeyType === 'rsa'
      ? verify(
          'sha256',
          said,
          {
            key: open_,
            padding: constants.RSA_PKCS1_PSS_PADDING,
            saltLength: 32,
          },
          signature,
        )
      : verify(null, said, open_, signature)
  }

  it('signs with Ed25519', async () => {
    expect(await signedBy(secret, ed.publicKey)).toBe(true)
  })

  it('signs with RSA, in both forms of a key', async () => {
    const { privateKey, publicKey } = rsa
    expect(await signedBy(pem(privateKey), publicKey)).toBe(true)
    expect(await signedBy(pem(privateKey, 'pkcs1'), publicKey)).toBe(true)
    // As it comes out of a file of settings, or without its first line.
    const flat = pem(privateKey, 'pkcs1').replace(/\n/g, '\\n')
    expect(await signedBy(flat, publicKey)).toBe(true)
    const bare = pem(privateKey).replace(/-----.*-----\n/g, '')
    expect(await signedBy(bare, publicKey)).toBe(true)
  })

  it('that is none is told as one', () => {
    const { exchange } = start()
    const locked = rsa.privateKey.export({
      type: 'pkcs8',
      format: 'pem',
      cipher: 'aes-256-cbc',
      passphrase: 'x',
    }) as string
    const other = generateKeyPairSync('ec', { namedCurve: 'P-256' })
    const wrong = [
      'my secret',
      locked,
      pem(other.privateKey),
      createPublicKey(rsa.privateKey).export({ type: 'spki', format: 'pem' }),
    ] as Array<string>
    for (const each of wrong) {
      expect(() =>
        exchange.connect({ key: { apiKey: KEY_ID, secret: each } }),
      ).toThrow(/private key of Kalshi/)
    }
  })

  it('has to be one that may trade', async () => {
    const list = (scopes: Array<string>, id = KEY_ID) => ({
      api_keys: [
        { api_key_id: 'other', name: 'other', scopes: ['read', 'write'] },
        { api_key_id: id, name: 'ours', scopes },
      ],
    })
    const check = async (keys: unknown) => {
      const { net, account } = start()
      net
        .answer('/portfolio/orders', { orders: [], cursor: '' })
        .answer('/api_keys', keys)
      return account.check()
    }
    expect(await check(list(['read', 'write']))).toBeNull()
    expect(await check(list(['read', 'write::trade']))).toBeNull()
    expect(await check(list(['read']))).toMatch(/"read" and "write"/)
    expect(await check(no(403, 'permission_denied', 'no'))).toBeNull()
  })

  it('that is wrong is told as wrong', async () => {
    const { net, account } = start()
    net
      .answer(
        '/portfolio/orders',
        no(
          401,
          'authentication_error',
          'We could not authenticate your request',
          'INCORRECT_API_KEY_SIGNATURE',
        ),
      )
      .answer('/api_keys', no(401, 'authentication_error', 'no'))
    expect(account.check()).rejects.toMatchObject({
      kind: 'key',
      said: 'The private key is not the one of this key ID',
    })
  })
})
