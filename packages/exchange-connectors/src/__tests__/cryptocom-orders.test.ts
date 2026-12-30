// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Accounts and orders at Crypto.com. Its messages are the ones of its manual
 * with the numbers of each case, and the signatures are made here a second time.
 */
import { createHmac } from 'node:crypto'
import { afterEach, describe, expect, it } from 'bun:test'
import { createExchange } from '../core/exchange'
import { cryptocom } from '../exchanges/cryptocom'
import { FakeNet, keptList, until, wait } from './pretend'
import type { Exchange } from '../core/exchange'
import type { AccountOrder, Market, Order } from '../types'

const key = { apiKey: 'my-key', secret: 'my-secret' }
const ID = '6d1b345e-2821-40e2-ad83-4ecb18a06876'
const API = 'https://api.crypto.com/exchange/v1'
const AT = 1_798_605_000_000

const btc: Market = {
  id: 'BTC_USD',
  kind: 'spot',
  base: 'BTC',
  quote: 'USD',
  open: true,
  price: { step: '0.01' },
  size: { step: '0.00001' },
  contractSize: 1,
}

let open: Exchange | null = null
afterEach(() => open?.close())

const ok = (method: string, result: object) => ({
  id: 1,
  method,
  code: 0,
  result,
})
const none = { data: [] }
/** A no comes with a number and a status that is no 200. */
const no = (code: number, message: string, status = 500) => {
  return new Response(JSON.stringify({ id: 1, code, message }), { status })
}
/** What it says when it does not know an order. */
const unknown = () => no(212, 'INVALID_ORDERID')

const DETAIL = '/private/get-order-detail'
const WAITING_DETAIL = '/private/advanced/get-order-detail'

function start({ paper = false, isWebPage = false } = {}) {
  const net = new FakeNet()
    .answer(DETAIL, unknown())
    .answer(WAITING_DETAIL, unknown())
  const exchange = createExchange(cryptocom, {
    network: { ...net.network, isWebPage },
    paper,
    markets: keptList(cryptocom, [btc], { paper }),
  })
  open = exchange
  /** All that was said on its connections. */
  const heard = () =>
    net.sockets.flatMap((socket) =>
      socket.sent.map((text) => ({ socket, text, frame: JSON.parse(text) })),
    )
  const answered = new Set<string>()
  /** Waits for something to be said there. */
  const next = async (method: string) => {
    const isIt = ({ text, frame }: { text: string; frame: any }) =>
      frame.method === method && !answered.has(text)
    await until(() => heard().some(isIt))
    const found = heard().find(isIt)!
    answered.add(found.text)
    return found
  }
  /** The same, and answers it. */
  const reply = async (method: string, answer: object = { code: 0 }) => {
    const { socket, frame } = await next(method)
    socket.says({ id: frame.id, method, ...answer })
    return { socket, frame }
  }
  const asked = () =>
    net.sent.map(({ url, body }) => [
      url.replace(API, ''),
      JSON.parse(body || '{}').params,
    ])
  const account = exchange.connect({ key })
  /** Sends an order, and says what went out for it and what came of it. */
  const place = async (order: Order, answer: object) => {
    const placed = account.placeOrder(order)
    if (!heard().some(({ frame }) => frame.method === 'public/auth')) {
      await reply('public/auth')
    }
    const method = `private/${'trigger' in order ? 'advanced/' : ''}create-order`
    const { frame } = await reply(method, answer)
    return { frame, result: await placed }
  }
  return { net, exchange, account, heard, next, reply, place, asked }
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
const placed = { code: 0, result: { client_oid: ID, order_id: '5755600460' } }

const hmac = (said: string) =>
  createHmac('sha256', key.secret).update(said).digest('hex')

describe('an order at Crypto.com', () => {
  const plain = { instrument_name: 'BTC_USD', client_oid: ID }
  const waits = { ...plain, side: 'SELL', ref_price_type: 'LAST_PRICE' }
  const cases: Array<[name: string, order: Order, params: object]> = [
    [
      'limit',
      limit,
      {
        ...plain,
        side: 'BUY',
        type: 'LIMIT',
        price: '49000',
        quantity: '0.01',
        time_in_force: 'GOOD_TILL_CANCEL',
        spot_margin: 'SPOT',
      },
    ],
    [
      'limit, only as a maker',
      { ...limit, side: 'sell', postOnly: true },
      {
        ...plain,
        side: 'SELL',
        type: 'LIMIT',
        price: '49000',
        quantity: '0.01',
        time_in_force: 'GOOD_TILL_CANCEL',
        exec_inst: ['POST_ONLY'],
        spot_margin: 'SPOT',
      },
    ],
    [
      'a purchase at market, for money',
      { ...market, size: { money: '600' } },
      {
        ...plain,
        side: 'BUY',
        type: 'MARKET',
        notional: '600',
        spot_margin: 'SPOT',
      },
    ],
    [
      'a purchase at market of so many coins',
      market,
      {
        ...plain,
        side: 'BUY',
        type: 'MARKET',
        quantity: '0.01',
        spot_margin: 'SPOT',
      },
    ],
    [
      'a sale at market',
      { ...market, side: 'sell' },
      {
        ...plain,
        side: 'SELL',
        type: 'MARKET',
        quantity: '0.01',
        spot_margin: 'SPOT',
      },
    ],
    [
      'a stop that sells at market',
      { ...market, side: 'sell', trigger: stop },
      { ...waits, type: 'STOP_LOSS', quantity: '0.01', ref_price: '45000' },
    ],
    [
      'a stop with a price',
      { ...limit, side: 'sell', price: '44900', trigger: stop },
      {
        ...waits,
        type: 'STOP_LIMIT',
        price: '44900',
        quantity: '0.01',
        ref_price: '45000',
        time_in_force: 'GOOD_TILL_CANCEL',
      },
    ],
    [
      'a target that sells at market',
      { ...market, side: 'sell', trigger: target },
      { ...waits, type: 'TAKE_PROFIT', quantity: '0.01', ref_price: '60000' },
    ],
    [
      'a target with a price',
      { ...limit, side: 'sell', price: '59900', trigger: target },
      {
        ...waits,
        type: 'TAKE_PROFIT_LIMIT',
        price: '59900',
        quantity: '0.01',
        ref_price: '60000',
        time_in_force: 'GOOD_TILL_CANCEL',
      },
    ],
  ]
  for (const [name, order, params] of cases) {
    it(name, async () => {
      const { place, net } = start()
      const { frame, result } = await place(order, placed)
      expect(frame).toEqual({
        id: expect.any(Number),
        method: `private/${'trigger' in order ? 'advanced/' : ''}create-order`,
        params,
        nonce: expect.any(Number),
      })
      // One that waits is filed apart, and its number says so.
      const front = 'trigger' in order ? 'advanced-' : ''
      expect(result).toMatchObject({
        state: 'accepted',
        id: `${front}5755600460`,
      })
      expect(net.sent).toEqual([])
      expect(net.socket.url).toBe('wss://stream.crypto.com/exchange/v1/user')
    })
  }

  it('goes out after the key was shown, and carries no mark', async () => {
    const { account, next, reply } = start()
    const result = account.placeOrder(limit)
    const { frame, socket } = await next('public/auth')
    const { id, nonce, sig, ...rest } = frame
    expect(rest).toEqual({ method: 'public/auth', api_key: 'my-key' })
    expect(sig).toBe(hmac(`public/auth${id}my-key${nonce}`))
    expect(Math.abs(nonce - Date.now())).toBeLessThan(5_000)
    expect(socket.sent).toHaveLength(1)
    socket.says({ id, method: 'public/auth', code: 0 })
    const { frame: order } = await reply('private/create-order', placed)
    // `broker_id` would be the mark of a broker.
    expect(JSON.stringify(order)).not.toMatch(/broker/i)
    expect(await result).toMatchObject({ state: 'accepted' })
  })

  it('is refused in words that help', async () => {
    const said = async (code: number, message: string) => {
      const { place } = start()
      const { result } = await place(limit, { code, message })
      return result
    }
    expect(await said(306, 'INSUFFICIENT_AVAILABLE_BALANCE')).toMatchObject({
      state: 'refused',
      error: { said: 'There is not enough in the account for this order' },
    })
    expect(await said(99999, 'SOMETHING_NEW')).toMatchObject({
      state: 'refused',
      error: { said: 'SOMETHING_NEW (99999)' },
    })
  })

  it('is refused at once when it does not accept the key', async () => {
    const { account, reply } = start()
    const result = account.placeOrder(limit)
    const at = Date.now()
    await reply('public/auth', { code: 40101, message: 'Unauthorized' })
    expect(await result).toMatchObject({
      state: 'refused',
      error: {
        kind: 'key',
        said: 'It does not know the key, or the secret is another one',
      },
    })
    expect(Date.now() - at).toBeLessThan(1_000)
  })

  it('that got lost is looked for by our id, in both places', async () => {
    const { net, account, reply, next, asked } = start()
    const lost = async () => {
      const result = account.placeOrder({ ...market, trigger: target })
      await reply('public/auth')
      const { socket } = await next('private/advanced/create-order')
      socket.drops()
      return result
    }
    // Neither place knows it moments later, so it never arrived.
    expect(await lost()).toMatchObject({ state: 'refused' })
    expect(asked().slice(0, 2)).toEqual([
      [DETAIL, { client_oid: ID }],
      [WAITING_DETAIL, { client_oid: ID }],
    ])
    net.answer(WAITING_DETAIL, ok('', waiting()))
    expect(await lost()).toMatchObject({
      state: 'accepted',
      id: 'advanced-6530219605991',
    })
  }, 30_000)

  it('for practice goes to the address for it', async () => {
    const { net, place } = start({ paper: true })
    const { result } = await place({ ...limit, mode: 'paper' }, placed)
    expect(result).toMatchObject({ state: 'accepted' })
    expect(net.socket.url).toBe('wss://uat-stream.3ona.co/exchange/v1/user')
  })
})

/** An order as its manual shows one. */
const row = (more: object = {}) => ({
  account_id: '52e7c00f-1324-5a6z-bfgt-de445bde21a5',
  order_id: '5755600460',
  client_oid: ID,
  order_type: 'LIMIT',
  time_in_force: 'GOOD_TILL_CANCEL',
  side: 'BUY',
  exec_inst: [],
  quantity: '0.01000',
  limit_price: '49000.00',
  order_value: '490.00000000',
  maker_fee_rate: '0.00250',
  taker_fee_rate: '0.00500',
  avg_price: '0',
  cumulative_quantity: '0',
  cumulative_value: '0',
  cumulative_fee: '0',
  status: 'ACTIVE',
  update_user_id: 'ce075bef-1234-4321-bd6g-ff9007252e63',
  order_date: '2026-12-30',
  instrument_name: 'BTC_USD',
  fee_instrument_name: 'BTC',
  create_time: AT,
  create_time_ns: `${AT}000000`,
  update_time: AT + 1,
  ...more,
})
/** One that waits for its trigger. */
const waiting = (more: object = {}) =>
  row({
    order_id: '6530219605991',
    exchange_order_id: '',
    order_type: 'STOP_LOSS',
    side: 'SELL',
    limit_price: '0',
    ref_price: '45000.00',
    ref_price_type: 'LAST_PRICE',
    status: 'PENDING',
    ...more,
  })
const filled = {
  status: 'FILLED',
  avg_price: '48999.50',
  cumulative_quantity: '0.01000',
  cumulative_value: '489.99500000',
  cumulative_fee: '0.00005',
}

describe('an account at Crypto.com', () => {
  it('signs what it asks, with all of it in the order of the letters', async () => {
    const { net, account } = start()
    net.answer('order-history', ok('', none))
    net.answer(DETAIL, ok('', row()))
    await account.pastOrders()
    await account.order(btc, { id: '5755600460' })
    expect(net.sent).toHaveLength(3)
    for (const { method, url, headers, body } of net.sent) {
      expect(method).toBe('POST')
      expect(headers).toEqual({ 'Content-Type': 'application/json' })
      const { id, method: what, api_key, nonce, params, sig } = JSON.parse(body)
      expect(url).toBe(`${API}/${what}`)
      expect(api_key).toBe('my-key')
      const said = Object.entries(params as Record<string, string>)
        .sort(([one], [other]) => (one < other ? -1 : 1))
        .flat()
        .join('')
      expect(sig).toBe(hmac(`${what}${id}my-key${said}${nonce}`))
      for (const value of Object.values(params)) expect(value).toBeString()
    }
  })

  const ends: Array<[name: string, raw: object, expected: object]> = [
    [
      'that filled',
      filled,
      {
        state: 'filled',
        type: 'limit',
        side: 'buy',
        price: '49000',
        size: '0.01',
        filled: '0.01',
        averagePrice: '48999.5',
        fee: { amount: '0.00005', currency: 'BTC' },
        createdAt: AT,
        updatedAt: AT + 1,
      },
    ],
    [
      'that wrote its fee as something taken away',
      { ...filled, cumulative_fee: '-0.00005' },
      { fee: { amount: '0.00005', currency: 'BTC' } },
    ],
    [
      'that was taken back half way',
      { ...filled, status: 'CANCELED', quantity: '0.02' },
      { state: 'cancelled', filled: '0.01', size: '0.02' },
    ],
    [
      'whose time was over',
      { status: 'EXPIRED' },
      { state: 'cancelled', filled: '0', averagePrice: null, fee: null },
    ],
    [
      'that it did not take in the end',
      { status: 'REJECTED', reason: '43005' },
      {
        state: 'refused',
        why: 'It would have been filled at once, and it was only to wait',
      },
    ],
    [
      'at market',
      { ...filled, order_type: 'MARKET', limit_price: '0' },
      { type: 'market', price: null, averagePrice: '48999.5' },
    ],
  ]
  for (const [name, raw, expected] of ends) {
    it(`tells of an order ${name}`, async () => {
      const { net, account, asked } = start()
      net.answer(DETAIL, ok('', row(raw)))
      const found = await account.order(btc, { id: '5755600460' })
      expect(found).toMatchObject({
        id: '5755600460',
        ownId: ID,
        market: btc,
        trigger: null,
        ...expected,
      })
      expect(asked()).toEqual([[DETAIL, { order_id: '5755600460' }]])
    })
  }

  it('does not call it a fee when it pays for the order', async () => {
    const { net, account } = start()
    const raw = row({ ...filled, maker_fee_rate: '-0.00010' })
    net.answer(DETAIL, ok('', raw))
    const found = await account.order(btc, { id: '5755600460' })
    expect(found).toMatchObject({ state: 'filled', fee: null })
  })

  it('reads a purchase for money that is over as one of what it bought', async () => {
    const { net, account } = start()
    const { quantity: __, ...raw } = row({
      ...filled,
      order_type: 'MARKET',
      limit_price: '0',
      status: 'CANCELED',
      notional: '490',
    }) as Record<string, unknown>
    net.answer(DETAIL, ok('', raw))
    const found = await account.order(btc, { id: '5755600460' })
    expect(found).toMatchObject({ state: 'filled', size: '0.01' })
  })

  it('lists what is open, in both of its places', async () => {
    const { net, account } = start()
    net
      .answer(
        '/private/advanced/get-open-orders',
        ok('', {
          data: [
            waiting(),
            waiting({
              order_id: '6530219605992',
              order_type: 'TAKE_PROFIT_LIMIT',
              limit_price: '59900',
              ref_price: '60000',
            }),
          ],
        }),
      )
      .answer(
        '/private/get-open-orders',
        ok('', {
          data: [row(), row({ order_id: '1', instrument_name: 'GONE_USD' })],
        }),
      )
    expect(await account.openOrders()).toMatchObject([
      {
        id: 'advanced-6530219605991',
        side: 'sell',
        type: 'market',
        price: null,
        trigger: stop,
        state: 'open',
      },
      {
        id: 'advanced-6530219605992',
        type: 'limit',
        price: '59900',
        trigger: target,
      },
      { id: '5755600460', type: 'limit', trigger: null, state: 'open' },
    ])
  })

  it('has what is over of a month, or of a day when it says no to that', async () => {
    const { net, account, asked } = start()
    net
      .answer(
        '/private/advanced/get-order-history',
        ok('', { data: [waiting({ status: 'CANCELED' })] }),
      )
      .answer(
        '/private/get-order-history',
        no(40004, 'Invalid date range', 400),
        ok('', { data: [row(filled)] }),
      )
    expect(await account.pastOrders()).toMatchObject([
      { id: '5755600460', state: 'filled' },
      { id: 'advanced-6530219605991', state: 'cancelled' },
    ])
    const past = asked().filter(([url]) => url === '/private/get-order-history')
    expect(past.map(([, about]) => about)).toEqual([
      { limit: '100', start_time: expect.stringMatching(/^\d{13}$/) },
      { limit: '100' },
    ])
  })

  it('follows a stop to what it became, and says why one is gone', async () => {
    const { net, account } = start()
    net
      .answer(
        WAITING_DETAIL,
        ok('', waiting({ status: 'FILLED', exchange_order_id: '888' })),
      )
      .answer(
        DETAIL,
        ok(
          '',
          row({
            ...filled,
            order_id: '888',
            client_oid: '888',
            order_type: 'MARKET',
            side: 'SELL',
          }),
        ),
      )
    const id = 'advanced-6530219605991'
    expect(await account.order(btc, { id })).toMatchObject({
      id,
      ownId: ID,
      side: 'sell',
      state: 'filled',
      filled: '0.01',
      averagePrice: '48999.5',
    })
    net.answer(
      WAITING_DETAIL,
      ok(
        '',
        waiting({
          status: 'REJECTED',
          reject_reason: '306',
          exchange_order_id: '0',
        }),
      ),
    )
    expect(await account.order(btc, { id })).toMatchObject({
      state: 'refused',
      why: 'There is not enough in the account for this order',
    })
  })

  it('cancels an order where it is', async () => {
    const { account, reply } = start()
    const cancel = async (id: string, method: string, answer: object) => {
      const result = account.cancelOrder(btc, id)
      const { frame } = await reply(method, answer)
      expect(frame.params).toEqual({ order_id: id.replace('advanced-', '') })
      return result
    }
    const first = account.cancelOrder(btc, '5755600460')
    await reply('public/auth')
    await reply('private/cancel-order')
    expect(await first).toMatchObject({ state: 'cancelled' })
    expect(
      await cancel('advanced-6530219605991', 'private/advanced/cancel-order', {
        code: 0,
      }),
    ).toMatchObject({ state: 'cancelled' })
    // One that it does not know any more is over.
    expect(
      await cancel('77', 'private/cancel-order', {
        code: 212,
        message: 'INVALID_ORDERID',
      }),
    ).toMatchObject({
      state: 'refused',
      error: { message: 'Crypto.com has no such open order' },
    })
  })

  it('shows its money, with what orders hold set aside', async () => {
    const { net, account } = start()
    net.answer(
      '/private/user-balance',
      ok('', {
        data: [
          {
            total_available_balance: '4721.05',
            instrument_name: 'USD',
            position_balances: [
              {
                instrument_name: 'USD',
                quantity: '1000.0',
                reserved_qty: '31.2',
              },
              { instrument_name: 'BTC', quantity: '0.50', reserved_qty: '0' },
              { instrument_name: 'ETH', quantity: '0', reserved_qty: '0' },
              { instrument_name: 'CRO', quantity: '1', reserved_qty: '2' },
            ],
          },
        ],
      }),
    )
    expect(await account.balances()).toMatchObject([
      { currency: 'USD', total: '1000', available: '968.8' },
      { currency: 'BTC', total: '0.5', available: '0.5' },
      { currency: 'CRO', total: '1', available: '0' },
    ])
  })

  it('says that a key is wrong, and in a web page that it may be', async () => {
    const app = start()
    app.net.answer('/user-balance', no(40101, 'UNAUTHORIZED', 401))
    await expect(app.account.balances()).rejects.toMatchObject({
      kind: 'key',
      said: 'It does not know the key, or the secret is another one',
    })
    app.net.answer('/user-balance', no(40103, 'IP_ILLEGAL', 401))
    await expect(app.account.balances()).rejects.toMatchObject({
      said: 'The key only works from the internet addresses it was made for',
    })
    // A page is shown nothing of a no, which looks like a broken connection.
    const cutOff = () => {
      throw new TypeError('Failed to fetch')
    }
    for (const [isWebPage, said] of [
      [true, /did not accept the key. A web page cannot tell which$/],
      [false, /could not be reached$/],
    ] as const) {
      const { net, account } = start({ isWebPage })
      net.answer('/user-balance', cutOff)
      await expect(account.balances()).rejects.toMatchObject({
        kind: 'network',
        message: expect.stringMatching(said),
      })
    }
  })
})

describe('what an account at Crypto.com hears', () => {
  async function listen({ knows = 'user.advance.order' } = {}) {
    const all = start()
    const { net, account, reply, heard } = all
    net.answer('get-open-orders', ok('', none))
    const orders: Array<AccountOrder> = []
    const states: Array<string> = []
    account.watchOrders(
      (order) => orders.push(order),
      ({ is }) => states.push(is),
    )
    await reply('public/auth')
    const answered = new Set<string>()
    const joins = () =>
      heard().flatMap(({ frame }) =>
        frame.method === 'subscribe' ? (frame.params.channels as [string]) : [],
      )
    /** Says yes to what it knows and no to the rest. */
    const answer = () => {
      for (const channel of joins()) {
        if (answered.has(channel)) continue
        answered.add(channel)
        const isKnown = channel === 'user.order' || channel === knows
        net.socket.says(
          isKnown
            ? {
                id: 1,
                method: 'subscribe',
                code: 0,
                result: { subscription: channel, channel, data: [] },
              }
            : {
                id: 1,
                method: 'subscribe',
                code: 40003,
                channel,
                message: 'Unknown channel',
              },
        )
      }
    }
    await until(() => {
      answer()
      return states.includes('live')
    })
    const say = (channel: string, ...data: Array<object>) =>
      net.socket.says({
        id: -1,
        method: 'subscribe',
        code: 0,
        result: { subscription: channel, channel, data },
      })
    return { ...all, orders, states, say, joins }
  }

  it('is one order from the first news to the last', async () => {
    const { orders, say, states, joins } = await listen()
    expect(states.at(-1)).toBe('live')
    expect(joins()).toEqual(['user.order', 'user.advance.order'])
    say('user.order', row({ status: 'NEW' }))
    say('user.order', row({ cumulative_quantity: '0.004', avg_price: '49000' }))
    say('user.order', row(filled))
    await until(() => orders.at(-1)?.state === 'filled')
    expect(orders.map(({ state, filled: so }) => [state, so])).toEqual([
      ['open', '0'],
      ['open', '0.004'],
      ['filled', '0.01'],
    ])
    expect(orders.at(-1)).toMatchObject({ id: '5755600460', ownId: ID })
  })

  for (const knows of ['user.advance.order', 'user.advanced.order']) {
    it(`hears of a stop under ${knows}, and of what it became`, async () => {
      const { orders, say, states } = await listen({ knows })
      expect(states.at(-1)).toBe('live')
      say(knows, waiting())
      await until(() => orders.length > 0)
      expect(orders).toMatchObject([
        { id: 'advanced-6530219605991', trigger: stop, state: 'open' },
      ])
      const sale = { order_id: '888', order_type: 'MARKET', side: 'SELL' }
      say(knows, waiting({ status: 'FILLED', exchange_order_id: '888' }))
      say('user.order', row({ ...filled, ...sale, client_oid: 'other' }))
      await until(() => orders.at(-1)?.state === 'filled')
      expect(new Set(orders.map(({ id }) => id))).toEqual(
        new Set(['advanced-6530219605991']),
      )
      expect(orders.at(-1)).toMatchObject({
        ownId: ID,
        state: 'filled',
        filled: '0.01',
        averagePrice: '48999.5',
      })
      expect(orders.filter(({ state }) => state === 'filled')).toHaveLength(1)
    })
  }

  it('says when its key stops being good', async () => {
    const { account, reply } = start()
    const states: Array<any> = []
    account.watchOrders(
      () => {},
      (state) => states.push(state),
    )
    await reply('public/auth', { code: 40101, message: 'Unauthorized' })
    await until(() => states.some(({ is }) => is === 'refused'))
    expect(states.at(-1)).toMatchObject({
      is: 'refused',
      error: { kind: 'key' },
    })
    await wait(5)
  })
})
