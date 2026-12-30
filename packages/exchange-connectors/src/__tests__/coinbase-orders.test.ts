// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Accounts and orders at Coinbase. Its messages are the ones of its manual with
 * the numbers of each case. The keys are made up here, and what they sign is
 * checked by the cryptography that comes with Node, which is not ours.
 */
import { createPublicKey, generateKeyPairSync, verify } from 'node:crypto'
import { afterEach, describe, expect, it } from 'bun:test'
import { createExchange } from '../core/exchange'
import { coinbase } from '../exchanges/coinbase'
import { FakeNet, keptList, until } from './pretend'
import type { KeyObject } from 'node:crypto'
import type { Exchange } from '../core/exchange'
import type { AccountOrder, Market, Order } from '../types'

const ID = '6d1b345e-2821-40e2-ad83-4ecb18a06876'
const NAME = 'organizations/my-company/apiKeys/my-key'
const API = 'https://api.coinbase.com/api/v3/brokerage'

/** The older kind, as the file Coinbase lets people download has it. */
const older = generateKeyPairSync('ec', { namedCurve: 'P-256' })
const pem = older.privateKey.export({ type: 'sec1', format: 'pem' }) as string
/** The newer kind: 32 bytes of key and the 32 of its public half. */
const newer = generateKeyPairSync('ed25519')
const { d, x } = newer.privateKey.export({ format: 'jwk' })
const base64 = Buffer.concat([
  Buffer.from(d as string, 'base64url'),
  Buffer.from(x as string, 'base64url'),
]).toString('base64')

const key = { apiKey: NAME, secret: base64 }

const btc: Market = {
  id: 'BTC-USD',
  kind: 'spot',
  base: 'BTC',
  quote: 'USD',
  open: true,
  price: { step: '0.01' },
  size: { step: '0.00000001', min: '0.00000001', minWorth: '1' },
  contractSize: 1,
  own: { book: 'BTC-USD' },
}

let open: Exchange | null = null
afterEach(() => open?.close())

function start({ paper = false, secret = base64, isWebPage = false } = {}) {
  const net = new FakeNet()
  const exchange = createExchange(coinbase, {
    network: { ...net.network, isWebPage },
    paper,
    markets: keptList(coinbase, [btc], { paper }),
  })
  open = exchange
  const requests = () =>
    net.sent.map(({ method, url, body }) => [
      `${method} ${url}`,
      body ? JSON.parse(body) : null,
    ])
  const account = exchange.connect({ key: { ...key, secret } })
  return { net, exchange, requests, account }
}

function readToken(token: string, by: KeyObject) {
  const [head, claims, signature] = token.split('.')
  const part = (text: string) =>
    JSON.parse(Buffer.from(text, 'base64url').toString())
  const header = part(head)
  const isGood = verify(
    header.alg === 'EdDSA' ? null : 'sha256',
    Buffer.from(`${head}.${claims}`),
    { key: by, dsaEncoding: 'ieee-p1363' },
    Buffer.from(signature, 'base64url'),
  )
  return { header, claims: part(claims), isGood }
}

const taken = (id = 'o-1') => ({
  success: true,
  failure_reason: 'UNKNOWN_FAILURE_REASON',
  order_id: id,
  success_response: {
    order_id: id,
    product_id: 'BTC-USD',
    side: 'BUY',
    client_order_id: ID,
  },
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

const cases: Array<[name: string, order: Order, side: string, body: object]> = [
  [
    'a limit order',
    limit,
    'BUY',
    {
      limit_limit_gtc: {
        base_size: '0.01',
        limit_price: '50000',
        post_only: false,
      },
    },
  ],
  [
    'one that only waits in the book',
    { ...limit, postOnly: true },
    'BUY',
    {
      limit_limit_gtc: {
        base_size: '0.01',
        limit_price: '50000',
        post_only: true,
      },
    },
  ],
  [
    'a purchase at market, in coins',
    market,
    'BUY',
    { market_market_ioc: { base_size: '0.01' } },
  ],
  [
    'a purchase at market, for money',
    { ...market, size: { money: '250' } },
    'BUY',
    { market_market_ioc: { quote_size: '250' } },
  ],
  [
    'a sale at market',
    { ...market, side: 'sell' },
    'SELL',
    { market_market_ioc: { base_size: '0.01' } },
  ],
  [
    'a stop with a price of its own',
    { ...limit, side: 'sell', price: '44900', trigger: stop },
    'SELL',
    {
      stop_limit_stop_limit_gtc: {
        base_size: '0.01',
        limit_price: '44900',
        stop_price: '45000',
        stop_direction: 'STOP_DIRECTION_STOP_DOWN',
      },
    },
  ],
  [
    'a target with a price of its own',
    { ...limit, side: 'sell', price: '59900', trigger: target },
    'SELL',
    {
      stop_limit_stop_limit_gtc: {
        base_size: '0.01',
        limit_price: '59900',
        stop_price: '60000',
        stop_direction: 'STOP_DIRECTION_STOP_UP',
      },
    },
  ],
  [
    'a purchase once the price has risen',
    { ...limit, price: '60100', trigger: { kind: 'stop', price: '60000' } },
    'BUY',
    {
      stop_limit_stop_limit_gtc: {
        base_size: '0.01',
        limit_price: '60100',
        stop_price: '60000',
        stop_direction: 'STOP_DIRECTION_STOP_UP',
      },
    },
  ],
  [
    'a stop and a target for the same coins',
    { ...market, side: 'sell', trigger: stop, otherTrigger: target },
    'SELL',
    {
      trigger_bracket_gtc: {
        base_size: '0.01',
        limit_price: '60000',
        stop_trigger_price: '45000',
      },
    },
  ],
  [
    'the same, the other way round',
    { ...market, side: 'sell', trigger: target, otherTrigger: stop },
    'SELL',
    {
      trigger_bracket_gtc: {
        base_size: '0.01',
        limit_price: '60000',
        stop_trigger_price: '45000',
      },
    },
  ],
]

describe('an order at Coinbase', () => {
  for (const [name, order, side, body] of cases) {
    const told = {
      product_id: 'BTC-USD',
      side,
      order_configuration: body,
    }
    it(`leaves as it was asked for: ${name}`, async () => {
      const { net, account, requests } = start()
      net.answer('/orders', taken())
      expect(await account.placeOrder(order)).toMatchObject({
        state: 'accepted',
        id: 'o-1',
      })
      expect(requests()).toEqual([
        [`POST ${API}/orders`, { client_order_id: ID, ...told }],
      ])
    })

    it(`is only looked over on paper: ${name}`, async () => {
      const { net, account, requests } = start({ paper: true })
      net.answer('/orders/preview', { order_total: '500', errs: [] })
      const answer = await account.placeOrder({ ...order, mode: 'paper' })
      expect(answer).toEqual({ state: 'checked' })
      expect(requests()).toEqual([[`POST ${API}/orders/preview`, told]])
    })
  }

  it('is signed with either kind of key, each time anew', async () => {
    const kinds: Array<[string, KeyObject, string]> = [
      [base64, newer.publicKey, 'EdDSA'],
      [pem, older.publicKey, 'ES256'],
    ]
    for (const [secret, by, alg] of kinds) {
      const { net, account } = start({ secret })
      net.answer('/orders', taken())
      await account.placeOrder(limit)
      await account.placeOrder(limit)
      const tokens = net.sent.map(({ headers }) => {
        const { Authorization, ...others } = headers
        // Nothing else goes along, no mark of anybody.
        expect(others).toEqual({ 'Content-Type': 'application/json' })
        return readToken(Authorization.replace(/^Bearer /, ''), by)
      })
      const [{ header, claims, isGood }, second] = tokens
      expect([isGood, second.isGood]).toEqual([true, true])
      const { nonce, ...head } = header
      expect(head).toEqual({ alg, typ: 'JWT', kid: NAME })
      expect(nonce).toMatch(/^[0-9a-f]{32}$/)
      expect(second.header.nonce).not.toBe(nonce)
      const { nbf, exp, ...who } = claims
      expect(who).toEqual({
        iss: 'cdp',
        sub: NAME,
        uri: 'POST api.coinbase.com/api/v3/brokerage/orders',
      })
      expect(Math.abs(nbf - Date.now() / 1_000)).toBeLessThan(5)
      expect(exp - nbf).toBe(120)
    }
  })

  it('names its address without the question behind it', async () => {
    const { net, account } = start()
    net.answer('/historical/batch', { orders: [], has_next: false })
    await account.openOrders()
    const [{ url, headers }] = net.sent
    expect(url).toContain('?')
    const token = headers.Authorization.slice(7)
    expect(readToken(token, newer.publicKey).claims.uri).toBe(
      'GET api.coinbase.com/api/v3/brokerage/orders/historical/batch',
    )
  })

  it('takes the secret however it was pasted', async () => {
    const modern = { type: 'pkcs8', format: 'pem' } as const
    const ways: Array<[KeyObject, string]> = [
      [older.privateKey, pem],
      [older.privateKey, pem.replace(/\n/g, '\\n')],
      [older.privateKey, `"${pem.replace(/\n/g, '\\n')}"`],
      [older.privateKey, pem.replace(/\n/g, ' ')],
      [older.privateKey, pem.replace(/\n/g, '').trim()],
      [older.privateKey, pem.replace(/\n/g, '\r\n')],
      [older.privateKey, older.privateKey.export(modern) as string],
      [newer.privateKey, newer.privateKey.export(modern) as string],
      [newer.privateKey, ` ${base64}\n`],
      [
        newer.privateKey,
        Buffer.from(d as string, 'base64url').toString('base64'),
      ],
    ]
    for (const [half, secret] of ways) {
      const { net, account } = start({ secret })
      net.answer('/orders', taken())
      const answer = await account.placeOrder(limit)
      expect(answer.state).toBe('accepted')
      const token = net.sent[0].headers.Authorization.slice(7)
      const by = createPublicKey(half)
      expect(readToken(token, by).isGood).toBe(true)
    }
  })

  it('goes nowhere with a secret of something else', () => {
    const other = generateKeyPairSync('ec', { namedCurve: 'secp384r1' })
    const wrong = [
      'my-secret',
      Buffer.alloc(64, 1).toString('base64'),
      pem.slice(0, 80),
      other.privateKey.export({ type: 'sec1', format: 'pem' }) as string,
    ]
    for (const secret of wrong) {
      let error: any = null
      try {
        start({ secret })
      } catch (cause) {
        error = cause
      }
      expect(error).toMatchObject({ kind: 'key' })
      expect(error.message).toContain('no secret of Coinbase')
      expect(error.message).not.toContain(secret)
    }
  })

  it('goes nowhere when Coinbase would not do what it says', async () => {
    const { net, account } = start()
    const orders: Array<[object, string]> = [
      [{ ...market, side: 'sell', trigger: stop }, 'Give it a limit price'],
      [{ ...market, side: 'sell', size: { money: '100' } }, 'money'],
      [{ ...limit, size: { money: '100' } }, 'money'],
      [{ ...limit, exits: { stop: '45000' } }, 'no stop or target along'],
      [{ ...limit, reduceOnly: true }, 'spot has none'],
      [{ ...limit, price: '50000.001' }, '50000 would'],
      [{ ...limit, mode: 'paper' }, 'paper'],
    ]
    for (const [order, words] of orders) {
      const answer = await account.placeOrder(order as Order)
      expect(answer.state).toBe('refused')
      if (answer.state !== 'refused') continue
      expect(answer.error.message).toContain(words)
    }
    expect(net.sent).toEqual([])
  })

  it('that Coinbase says no to is refused, in its words', async () => {
    const no = (error_response: object) => ({ success: false, error_response })
    const said: Array<[object, object]> = [
      [
        no({
          error: 'INSUFFICIENT_FUND',
          message: 'Insufficient balance in source account',
          error_details: '',
          preview_failure_reason: 'PREVIEW_INSUFFICIENT_FUND',
          new_order_failure_reason: 'UNKNOWN_FAILURE_REASON',
        }),
        { kind: 'refused', said: 'Insufficient balance in source account' },
      ],
      [
        no({
          error: 'UNKNOWN_FAILURE_REASON',
          message: '',
          error_details: '',
          preview_failure_reason: 'PREVIEW_STOP_PRICE_ABOVE_LAST_TRADE_PRICE',
        }),
        { kind: 'refused', said: 'Stop price above last trade price' },
      ],
      [no({}), { kind: 'refused', said: 'Not taken' }],
      [
        no({ preview_failure_reason: 'PREVIEW_GEOFENCING_RESTRICTION' }),
        { kind: 'region' },
      ],
    ]
    for (const [answer, error] of said) {
      const { net, account } = start()
      net.answer('/orders', answer)
      expect(await account.placeOrder(limit)).toMatchObject({
        state: 'refused',
        error,
      })
      expect(net.sent).toHaveLength(1)
    }
  })

  it('that would not be taken is refused on paper too', async () => {
    const { net, account } = start({ paper: true })
    net.answer('/orders/preview', { errs: ['PREVIEW_INSUFFICIENT_FUND'] })
    expect(await account.placeOrder({ ...limit, mode: 'paper' })).toMatchObject(
      { state: 'refused', error: { said: 'Insufficient fund' } },
    )
  })

  it('from a web page stays there, because Coinbase answers none', async () => {
    const { net, account } = start({ isWebPage: true })
    const answer = await account.placeOrder(limit)
    expect(answer).toMatchObject({
      state: 'refused',
      error: { kind: 'needs-app' },
    })
    expect(net.sent).toEqual([])
  })
})

/** An order as its list tells it. */
const raw = (more: object = {}) => ({
  order_id: 'o-1',
  product_id: 'BTC-USD',
  user_id: 'me',
  order_configuration: {
    limit_limit_gtc: {
      base_size: '0.01',
      limit_price: '50000',
      post_only: false,
    },
  },
  side: 'BUY',
  client_order_id: ID,
  status: 'OPEN',
  time_in_force: 'GOOD_UNTIL_CANCELLED',
  created_time: '2026-12-30T01:00:00.123456Z',
  completion_percentage: '0',
  filled_size: '0',
  average_filled_price: '0',
  fee: '',
  number_of_fills: '0',
  filled_value: '0',
  size_in_quote: false,
  total_fees: '0',
  total_value_after_fees: '0',
  trigger_status: 'INVALID_ORDER_TYPE',
  order_type: 'LIMIT',
  reject_reason: 'REJECT_REASON_UNSPECIFIED',
  reject_message: '',
  cancel_message: '',
  last_fill_time: null,
  ...more,
})
const list = (...orders: Array<object>) => ({
  orders,
  sequence: '0',
  has_next: false,
  cursor: '',
})

describe('an account at Coinbase', () => {
  it('lists what is open, page after page', async () => {
    const { net, account } = start()
    net
      .answer('cursor=p2', list(raw({ order_id: 'o-2' })))
      .answer('/historical/batch', {
        ...list(
          raw({ filled_size: '0.004', average_filled_price: '49990' }),
          raw({ order_id: 'of something not listed', product_id: 'XXX-USD' }),
        ),
        has_next: true,
        cursor: 'p2',
      })
    const orders = await account.openOrders()
    expect(net.sent.map(({ url }) => url)).toEqual([
      `${API}/orders/historical/batch?order_status=OPEN&product_type=SPOT&limit=100`,
      `${API}/orders/historical/batch?order_status=OPEN&product_type=SPOT&limit=100&cursor=p2`,
    ])
    expect(orders.map(({ id }) => id).sort()).toEqual(['o-1', 'o-2'])
    expect(orders.find(({ id }) => id === 'o-1')).toMatchObject({
      ownId: ID,
      market: btc,
      side: 'buy',
      type: 'limit',
      price: '50000',
      trigger: null,
      size: '0.01',
      filled: '0.004',
      averagePrice: '49990',
      state: 'open',
      createdAt: Date.parse('2026-12-30T01:00:00.123Z'),
    })
  })

  it('knows what each of them waits for', async () => {
    const waits = (side: string, direction: string) =>
      raw({
        order_id: `${side} ${direction}`,
        side,
        order_configuration: {
          stop_limit_stop_limit_gtc: {
            base_size: '0.01',
            limit_price: '44900',
            stop_price: '45000',
            stop_direction: `STOP_DIRECTION_STOP_${direction}`,
          },
        },
      })
    const { net, account } = start()
    net.answer(
      '/historical/batch',
      list(
        waits('SELL', 'DOWN'),
        waits('SELL', 'UP'),
        waits('BUY', 'UP'),
        waits('BUY', 'DOWN'),
        raw({
          order_id: 'pair',
          side: 'SELL',
          order_configuration: {
            trigger_bracket_gtc: {
              base_size: '0.01',
              limit_price: '60000',
              stop_trigger_price: '45000',
            },
          },
        }),
      ),
    )
    const orders = await account.openOrders()
    const found = Object.fromEntries(
      orders.map(({ id, type, price, trigger, otherTrigger }) => [
        id,
        [type, price, trigger, otherTrigger],
      ]),
    )
    const at = { price: '45000' }
    expect(found).toEqual({
      'SELL DOWN': ['limit', '44900', { kind: 'stop', ...at }, null],
      'SELL UP': ['limit', '44900', { kind: 'target', ...at }, null],
      'BUY UP': ['limit', '44900', { kind: 'stop', ...at }, null],
      'BUY DOWN': ['limit', '44900', { kind: 'target', ...at }, null],
      pair: ['market', null, { kind: 'stop', ...at }, target],
    })
  })

  it('tells what is over, and how it ended', async () => {
    const { net, account } = start()
    net.answer(
      '/historical/batch',
      list(
        raw({ order_id: 'still there' }),
        raw({
          order_id: 'bought',
          status: 'FILLED',
          order_configuration: { market_market_ioc: { quote_size: '250' } },
          filled_size: '0.005',
          average_filled_price: '49900',
          total_fees: '1.5',
          last_fill_time: '2026-12-30T01:00:01Z',
        }),
        raw({
          order_id: 'taken back',
          status: 'CANCELLED',
          cancel_message: 'User requested cancel',
        }),
        raw({
          order_id: 'never there',
          status: 'FAILED',
          reject_reason: 'REJECT_REASON_INSUFFICIENT_FUNDS',
          reject_message: 'Not enough USD',
        }),
      ),
    )
    const orders = await account.pastOrders()
    const found = Object.fromEntries(
      orders.map(({ id, state, why, size, averagePrice, fee }) => [
        id,
        [state, why, size, averagePrice, fee],
      ]),
    )
    expect(found).toEqual({
      bought: [
        'filled',
        null,
        '0.005',
        '49900',
        { amount: '1.5', currency: 'USD' },
      ],
      'taken back': ['cancelled', null, '0.01', null, null],
      'never there': ['refused', 'Not enough USD', '0.01', null, null],
    })
  })

  it('looks for an order whose answer got lost, by our id', async () => {
    const { net, account } = start()
    net
      .answer('/historical/batch', list(raw({ client_order_id: 'x' }), raw()))
      .answer('POST', () => {
        throw new TypeError('gone')
      })
    expect(await account.placeOrder(limit)).toMatchObject({
      state: 'accepted',
      id: 'o-1',
    })
    const asked = new URL(net.sent[1].url).searchParams
    expect(asked.get('product_ids')).toBe('BTC-USD')
    const since = Date.parse(asked.get('start_date') as string)
    expect(Date.now() - since).toBeGreaterThan(86_000_000)
  })

  it('does not take a list that is kept back for an empty one', async () => {
    const { net, account } = start()
    net.answer('/historical/batch', {
      ...list(),
      proof_token_required: true,
    })
    await expect(account.openOrders()).rejects.toMatchObject({
      kind: 'refused',
      said: expect.stringContaining('confirm who you are'),
    })
    net.answer('/historical/batch', {
      ...list(raw({ client_order_id: 'x' })),
      proof_token_required: true,
    })
    await expect(account.order(btc, { ownId: ID })).rejects.toMatchObject({
      kind: 'unreadable',
    })
  })

  it('has one order by its number, or none', async () => {
    const { net, account } = start()
    net
      .answer('/historical/o-1', { order: raw() })
      .answer(
        '/historical/o-9',
        new Response(
          JSON.stringify({ error: 'NOT_FOUND', message: 'order not found' }),
          { status: 404 },
        ),
      )
    expect(await account.order(btc, { id: 'o-1' })).toMatchObject({
      id: 'o-1',
    })
    expect(await account.order(btc, { id: 'o-9' })).toBeNull()
  })

  it('takes an order back, and says when there is none', async () => {
    const { net, account, requests } = start()
    const answer = (success: boolean, failure_reason: string) => ({
      results: [{ success, failure_reason, order_id: 'o-1' }],
    })
    net.answer(
      '/batch_cancel',
      answer(true, 'UNKNOWN_CANCEL_FAILURE_REASON'),
      answer(false, 'DUPLICATE_CANCEL_REQUEST'),
      answer(false, 'UNKNOWN_CANCEL_ORDER'),
      answer(false, 'INVALID_CANCEL_REQUEST'),
    )
    expect(await account.cancelOrder(btc, 'o-1')).toEqual({
      state: 'cancelled',
    })
    expect(requests()).toEqual([
      [`POST ${API}/orders/batch_cancel`, { order_ids: ['o-1'] }],
    ])
    expect(await account.cancelOrder(btc, 'o-1')).toEqual({
      state: 'cancelled',
    })
    expect(await account.cancelOrder(btc, 'o-1')).toMatchObject({
      state: 'refused',
      error: { kind: 'gone' },
    })
    expect(await account.cancelOrder(btc, 'o-1')).toMatchObject({
      state: 'refused',
      error: { kind: 'refused', said: 'Invalid cancel request' },
    })
  })

  it('has only the money that can trade', async () => {
    const wallet = (currency: string, free: string, hold = '0', more = {}) => ({
      uuid: 'u',
      currency,
      available_balance: { value: free, currency },
      hold: { value: hold, currency },
      type: 'ACCOUNT_TYPE_CRYPTO',
      platform: 'ACCOUNT_PLATFORM_CONSUMER',
      ...more,
    })
    const { net, account } = start()
    net
      .answer('cursor=c2', {
        accounts: [
          wallet('BTC', '0.5', '0.25'),
          wallet('ETH', '9', '0', { type: 'ACCOUNT_TYPE_VAULT' }),
        ],
        has_next: false,
      })
      .answer('/accounts', {
        accounts: [
          wallet('USD', '100.5', '20'),
          wallet('USD', '7', '0', {
            platform: 'ACCOUNT_PLATFORM_CFM_CONSUMER',
          }),
          wallet('SOL', '0'),
        ],
        has_next: true,
        cursor: 'c2',
      })
    expect(await account.balances()).toEqual([
      { currency: 'USD', total: '120.5', available: '100.5' },
      { currency: 'BTC', total: '0.75', available: '0.5' },
    ])
  })

  it('says what a key may not do', async () => {
    const { net, account } = start()
    net.answer(
      '/key_permissions',
      { can_view: true, can_trade: true, can_transfer: false },
      { can_view: true, can_trade: false, can_transfer: false },
    )
    expect(await account.check()).toBeNull()
    expect(await account.check()).toContain('"Trade"')
    net.answer(
      '/key_permissions',
      new Response('Unauthorized\n', { status: 401 }),
    )
    await expect(account.check()).rejects.toMatchObject({ kind: 'key' })
  })
})

/** An order as the connection tells it. */
const word = (more: object = {}) => ({
  avg_price: '0',
  cancel_reason: '',
  client_order_id: ID,
  completion_percentage: '0',
  cumulative_quantity: '0',
  filled_value: '0',
  leaves_quantity: '0.01',
  limit_price: '50000',
  number_of_fills: '0',
  order_id: 'o-1',
  order_side: 'BUY',
  order_type: 'Limit',
  outstanding_hold_amount: '500',
  post_only: 'false',
  product_id: 'BTC-USD',
  product_type: 'SPOT',
  reject_reason: '',
  status: 'OPEN',
  stop_price: '',
  time_in_force: 'GOOD_UNTIL_CANCELLED',
  total_fees: '0',
  total_value_after_fees: '500',
  trigger_status: 'INVALID_ORDER_TYPE',
  creation_time: '2026-12-30T01:00:00.123Z',
  ...more,
})

describe('the connection of an account at Coinbase', () => {
  async function listen(orders: Array<object> = []) {
    const all = start()
    const { net, account } = all
    net.answer('/historical/batch', list(...orders))
    const heard: Array<AccountOrder> = []
    const states: Array<string> = []
    account.watchOrders(
      (order) => heard.push(order),
      ({ is }) => states.push(is),
    )
    await until(() => net.sockets.length > 0)
    let number = 0
    /** Its messages count up, whatever they are about. */
    const say = (channel: string, events: Array<object>, skips = 0) =>
      net.socket.says({
        channel,
        client_id: '',
        timestamp: '2026-12-30T01:00:05.123456789Z',
        sequence_num: (number += 1 + skips) - 1,
        events,
      })
    const update = (...each: Array<object>) =>
      say('user', [{ type: 'update', orders: each }])
    const opens = async () => {
      await until(() => net.socket.sent.length > 0)
      say('user', [{ type: 'snapshot', orders: [] }])
      say('subscriptions', [{ subscriptions: { user: ['me'] } }])
      await until(() => net.socket.sent.length > 1)
      say('subscriptions', [
        { subscriptions: { heartbeats: ['heartbeats'], user: ['me'] } },
      ])
    }
    return { ...all, heard, states, say, update, opens }
  }

  it('is opened with a token for no address, and kept with a heartbeat', async () => {
    const { net, states, opens } = await listen()
    expect(net.socket.url).toBe('wss://advanced-trade-ws-user.coinbase.com')
    await until(() => net.socket.sent.length > 0)
    const { jwt, ...first } = JSON.parse(net.socket.sent[0])
    expect(first).toEqual({ type: 'subscribe', channel: 'user' })
    const { claims, isGood } = readToken(jwt, newer.publicKey)
    expect(isGood).toBe(true)
    expect(Object.keys(claims).sort()).toEqual(['exp', 'iss', 'nbf', 'sub'])
    expect(states).not.toContain('live')
    await opens()
    expect(JSON.parse(net.socket.sent[1])).toEqual({
      type: 'subscribe',
      channel: 'heartbeats',
    })
    expect(states.at(-1)).toBe('live')
  })

  it('says that a key is wrong, and does not try it for ever', async () => {
    const { net, states } = await listen()
    await until(() => net.socket.sent.length > 0)
    net.socket.says({ type: 'error', message: 'authentication failure' })
    expect(states.at(-1)).toBe('refused')
    expect(net.sockets).toHaveLength(1)
  })

  it('hears an order from its beginning to its end', async () => {
    const { heard, update, opens } = await listen()
    await opens()
    update(word({ status: 'PENDING' }))
    update(word())
    update(
      word({
        cumulative_quantity: '0.004',
        leaves_quantity: '0.006',
        avg_price: '49990',
        total_fees: '0.8',
      }),
    )
    update(
      word({
        status: 'FILLED',
        cumulative_quantity: '0.01',
        leaves_quantity: '0',
        avg_price: '49995',
        total_fees: '2',
      }),
    )
    expect(
      heard.map(({ state, size, filled, averagePrice, fee }) => [
        state,
        size,
        filled,
        averagePrice,
        fee?.amount,
      ]),
    ).toEqual([
      ['open', '0.01', '0', null, undefined],
      ['open', '0.01', '0.004', '49990', '0.8'],
      ['filled', '0.01', '0.01', '49995', '2'],
    ])
    expect(heard.at(-1)).toMatchObject({
      id: 'o-1',
      ownId: ID,
      type: 'limit',
      price: '50000',
      fee: { amount: '2', currency: 'USD' },
    })
  })

  it('asks for what it does not say of a stop', async () => {
    const { net, heard, update, opens } = await listen()
    net.answer('/historical/o-1', {
      order: raw({
        side: 'SELL',
        order_configuration: {
          stop_limit_stop_limit_gtc: {
            base_size: '0.01',
            limit_price: '44900',
            stop_price: '45000',
            stop_direction: 'STOP_DIRECTION_STOP_DOWN',
          },
        },
      }),
    })
    await opens()
    update(
      word({
        order_side: 'SELL',
        order_type: 'Stop Limit',
        limit_price: '44900',
        stop_price: '45000',
      }),
    )
    await until(() => heard.length > 0)
    expect(heard).toHaveLength(1)
    expect(heard[0]).toMatchObject({
      side: 'sell',
      type: 'limit',
      price: '44900',
      trigger: stop,
      size: '0.01',
      state: 'open',
    })
  })

  it('knows a pair of ours from its first word', async () => {
    const { net, account, heard, update, opens } = await listen()
    await opens()
    net.answer('POST', taken())
    await account.placeOrder({
      ...market,
      side: 'sell',
      trigger: stop,
      otherTrigger: target,
    })
    update(word({ order_side: 'SELL', order_type: 'Bracket' }))
    expect(heard).toHaveLength(1)
    expect(heard[0]).toMatchObject({
      type: 'market',
      price: null,
      trigger: stop,
      otherTrigger: target,
      size: '0.01',
      state: 'open',
    })
  })

  it('does not take money that is left for coins', async () => {
    const { net, account, heard, update, opens } = await listen()
    await opens()
    net.answer('POST', taken()).answer('/historical/o-1', {
      order: raw({
        order_configuration: { market_market_ioc: { quote_size: '250' } },
      }),
    })
    await account.placeOrder({ ...market, size: { money: '250' } })
    const bought = { order_type: 'Market', limit_price: '0' }
    update(word({ ...bought, leaves_quantity: '250' }))
    update(
      word({
        ...bought,
        status: 'FILLED',
        cumulative_quantity: '0.005',
        leaves_quantity: '0',
        avg_price: '49900',
        total_fees: '1.5',
      }),
    )
    await until(() => heard.at(-1)?.state === 'filled')
    expect(heard.at(-1)).toMatchObject({ size: '0.005', filled: '0.005' })
    for (const { size } of heard) expect(Number(size)).toBeLessThan(1)
  })

  it('begins again when a message got lost', async () => {
    const { net, say, opens, states } = await listen()
    await opens()
    say('heartbeats', [{ heartbeat_counter: 1 }])
    expect(states.at(-1)).toBe('live')
    say('heartbeats', [{ heartbeat_counter: 3 }], 1)
    await until(() => states.at(-1) !== 'live' && net.sockets.length > 1)
    expect(states.at(-1)).not.toBe('live')
    expect(net.sockets).toHaveLength(2)
  })
})
