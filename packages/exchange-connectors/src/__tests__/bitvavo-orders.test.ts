// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Accounts and orders at Bitvavo. Its messages are the ones of its manual with
 * the numbers of each case, and one signature is the example it gives there.
 */
import { createHmac } from 'node:crypto'
import { afterEach, describe, expect, it } from 'bun:test'
import { createExchange } from '../core/exchange'
import { bitvavo } from '../exchanges/bitvavo'
import {
  bitvavoAccount,
  bitvavoAccountSocket,
} from '../exchanges/bitvavo-account'
import { FakeNet, keptList, until, wait } from './pretend'
import type { Exchange } from '../core/exchange'
import type { AccountOrder, Market, Order } from '../types'

const key = { apiKey: 'a1'.repeat(32), secret: 'my-secret' }
const ID = '2be7d0df-d8dc-7b93-a550-8876f3b393e9'
const ORDER = '80b5f04d-21fc-4ebe-9c5f-6d34f78ee477'
const AT = 1_798_617_000_000

const btc: Market = {
  id: 'BTC-EUR',
  kind: 'spot',
  base: 'BTC',
  quote: 'EUR',
  open: true,
  price: { step: '1' },
  size: { step: '0.00000001', minWorth: '5' },
  contractSize: 1,
}
const eth: Market = { ...btc, id: 'ETH-EUR', base: 'ETH' }

let open: Exchange | null = null
afterEach(() => open?.close())

type Said = { action: string; requestId?: number } & Record<string, any>
type No = { errorCode: number; error: string }
const no = (errorCode: number, error: string): No => ({ errorCode, error })
const unknown = no(240, 'No order found. Please be aware that...')

/** An account whose every word is answered, once it was let in. */
function start(
  answers: Record<string, object | ((said: Said) => object)> = {},
) {
  const net = new FakeNet()
  const exchange = createExchange(bitvavo, {
    network: net.network,
    markets: keptList(bitvavo, [btc, eth]),
  })
  open = exchange
  const heard: Array<Said> = []
  const given: typeof answers = {
    authenticate: { event: 'authenticate', authenticated: true },
    subscribe: { event: 'subscribed', subscriptions: { account: ['BTC-EUR'] } },
    privateGetOrder: unknown,
    privateGetOrdersOpen: [],
    ...answers,
  }
  const { connect } = net.network
  net.network.connect = async (url, events) => {
    const { send, close } = await connect(url, events)
    const socket = net.socket
    return {
      close,
      send: (text) => {
        send(text)
        const said = JSON.parse(text) as Said
        heard.push(said)
        const { action, requestId } = said
        const found = given[action]
        const answer = typeof found === 'function' ? found(said) : found
        if (!answer) return
        const isNo = 'errorCode' in answer
        queueMicrotask(() => {
          if (requestId === undefined) {
            socket.says(isNo ? { action, ...answer } : answer)
          } else {
            socket.says({
              action,
              requestId,
              ...(isNo ? answer : { response: answer }),
            })
          }
        })
      },
    }
  }
  const of = (action: string) =>
    heard.filter((said) => said.action === action).map(about)
  return { net, exchange, heard, of, given, account: exchange.connect({ key }) }
}
/** What was asked, without the parts that every question has. */
function about(said: Said) {
  const { action: _, requestId: __, ...rest } = said
  return rest
}

const limit = {
  id: ID,
  mode: 'live',
  market: btc,
  side: 'buy',
  type: 'limit',
  price: '40000',
  size: { coins: '0.01' },
} as const
const { price: _, ...market } = { ...limit, type: 'market' } as const
const stop = { kind: 'stop', price: '38000' } as const
const target = { kind: 'target', price: '50000' } as const

/** An order as its manual shows one. */
const row = (more: object = {}) => ({
  orderId: ORDER,
  clientOrderId: ID,
  operatorId: 1,
  market: 'BTC-EUR',
  created: AT,
  updated: AT + 1,
  status: 'new',
  side: 'buy',
  orderType: 'limit',
  amount: '0.01000000',
  amountRemaining: '0.01000000',
  price: '40000.00',
  onHold: '401',
  onHoldCurrency: 'EUR',
  timeInForce: 'GTC',
  postOnly: false,
  selfTradePrevention: 'decrementAndCancel',
  visible: true,
  filledAmount: '0',
  filledAmountQuote: '0',
  feePaid: '0',
  feeCurrency: 'EUR',
  fills: [],
  ...more,
})
const part = (more: object = {}) => ({
  id: '15d14b09-389d-4f83-9413-de9d0d8e7715',
  timestamp: AT + 1,
  amount: '0.01',
  price: '39999.00',
  taker: true,
  fee: '0.99',
  feeCurrency: 'EUR',
  settled: true,
  ...more,
})
const filled = {
  status: 'filled',
  amountRemaining: '0',
  filledAmount: '0.01000000',
  filledAmountQuote: '399.990000',
  feePaid: '0.99',
  fills: [part()],
}
/** One that waits, with the name of its kind left out as its manual has it. */
const waiting = (more: object = {}) =>
  row({
    status: 'awaitingTrigger',
    orderType: 'market',
    side: 'sell',
    price: undefined,
    triggerPrice: '38000.00',
    triggerAmount: '38000.00',
    triggerType: 'price',
    triggerReference: 'lastTrade',
    ...more,
  })

describe('an order at Bitvavo', () => {
  const plain = { market: 'BTC-EUR', clientOrderId: ID, operatorId: 1 }
  const byPrice = { triggerType: 'price', triggerReference: 'lastTrade' }
  const rests = { timeInForce: 'GTC' }
  const cases: Array<[name: string, order: Order, body: object]> = [
    [
      'limit',
      limit,
      {
        side: 'buy',
        orderType: 'limit',
        amount: '0.01',
        price: '40000',
        ...rests,
      },
    ],
    [
      'limit, only as a maker',
      { ...limit, side: 'sell', postOnly: true },
      {
        side: 'sell',
        orderType: 'limit',
        amount: '0.01',
        price: '40000',
        postOnly: true,
        ...rests,
      },
    ],
    [
      'a purchase at market, for money',
      { ...market, size: { money: '50' } },
      { side: 'buy', orderType: 'market', amountQuote: '50' },
    ],
    [
      'a purchase at market of so many coins',
      market,
      { side: 'buy', orderType: 'market', amount: '0.01' },
    ],
    [
      'a sale at market, for money',
      { ...market, side: 'sell', size: { money: '50' } },
      { side: 'sell', orderType: 'market', amountQuote: '50' },
    ],
    [
      'a stop that sells at market',
      { ...market, side: 'sell', trigger: stop },
      {
        side: 'sell',
        orderType: 'stopLoss',
        amount: '0.01',
        triggerAmount: '38000',
        ...byPrice,
      },
    ],
    [
      'a stop with a price',
      { ...limit, side: 'sell', price: '37900', trigger: stop },
      {
        side: 'sell',
        orderType: 'stopLossLimit',
        amount: '0.01',
        price: '37900',
        triggerAmount: '38000',
        ...byPrice,
        ...rests,
      },
    ],
    [
      'a target that sells at market',
      { ...market, side: 'sell', trigger: target },
      {
        side: 'sell',
        orderType: 'takeProfit',
        amount: '0.01',
        triggerAmount: '50000',
        ...byPrice,
      },
    ],
    [
      'a target with a price',
      { ...limit, side: 'sell', price: '49900', trigger: target },
      {
        side: 'sell',
        orderType: 'takeProfitLimit',
        amount: '0.01',
        price: '49900',
        triggerAmount: '50000',
        ...byPrice,
        ...rests,
      },
    ],
  ]
  for (const [name, order, body] of cases) {
    it(name, async () => {
      const { account, net, of } = start({ privateCreateOrder: row() })
      expect(await account.placeOrder(order)).toMatchObject({
        state: 'accepted',
        id: ORDER,
      })
      expect(of('privateCreateOrder')).toEqual([{ ...plain, ...body }])
      expect(net.sent).toEqual([])
      expect(net.socket.url).toBe('wss://ws.bitvavo.com/v2/')
    })
  }

  it('says what became of it at once', async () => {
    const { account } = start({
      privateCreateOrder: row({ ...filled, orderType: 'market' }),
    })
    expect(await account.placeOrder(market)).toMatchObject({
      state: 'accepted',
      id: ORDER,
      filled: '0.01',
      averagePrice: '39999',
    })
  })

  it('goes out after the key was shown', async () => {
    const { account, heard } = start({ privateCreateOrder: row() })
    await account.placeOrder(limit)
    expect(heard.map(({ action }) => action)).toEqual([
      'authenticate',
      'privateCreateOrder',
    ])
    const [{ key: apiKey, signature, timestamp }] = heard
    expect(apiKey).toBe(key.apiKey)
    expect(Math.abs(timestamp - Date.now())).toBeLessThan(5_000)
    const said = `${timestamp}GET/v2/websocket`
    expect(signature).toBe(
      createHmac('sha256', key.secret).update(said).digest('hex'),
    )
  })

  it('is signed as its manual signs', () => {
    const said = bitvavoAccountSocket.signIn?.(
      { apiKey: 'bitvavo', secret: 'bitvavo' },
      1548175200641,
      { region: null, paper: false },
    )
    expect(JSON.parse(said as string)).toEqual({
      action: 'authenticate',
      key: 'bitvavo',
      signature:
        '653fc0505431c63a043273da4bd2f0927eae83948d796084f313e5d1131b0d6f',
      timestamp: 1548175200641,
    })
  })

  it('has an id of the form it wants, always the same for the same', () => {
    const { ownId } = bitvavoAccount
    expect(ownId(ID)).toBe(ID)
    expect(ownId(ID.replaceAll('-', '').toUpperCase())).toBe(ID)
    const made = ownId('my-order')
    expect(made).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)
    expect(ownId('my-order')).toBe(made)
    expect(ownId('my-order-2')).not.toBe(made)
  })

  const refusals: Array<[code: number, said: string, kind: string]> = [
    [
      216,
      'You do not have sufficient balance to complete this operation.',
      'refused',
    ],
    [
      217,
      'Minimum order size in quote currency is 5 EUR or 0.001 BTC.',
      'refused',
    ],
    [219, 'The market is no longer listed.', 'unlisted'],
    [307, 'Your IP is not in the whitelist for this API key.', 'key'],
  ]
  it.each(refusals)('is refused with %d in its own words', async (...all) => {
    const [code, said, kind] = all
    const { account } = start({ privateCreateOrder: no(code, said) })
    expect(await account.placeOrder(limit)).toMatchObject({
      state: 'refused',
      error: { kind, said: `${said} (${code})` },
    })
  })

  it('is refused at once when it does not accept the key', async () => {
    const { account, heard } = start({
      authenticate: no(305, 'No active API key found.'),
    })
    expect(await account.placeOrder(limit)).toMatchObject({
      state: 'refused',
      error: { kind: 'key', said: 'No active API key found. (305)' },
    })
    expect(heard.map(({ action }) => action)).toEqual(['authenticate'])
  })

  it('that got lost is looked for by our id', async () => {
    const all = start()
    const { net, account, given, of } = all
    const lose = () => {
      setTimeout(() => net.socket.drops(), 0)
      return undefined as unknown as object
    }
    given.privateCreateOrder = lose
    // It does not know it moments later, so it never arrived.
    expect(await account.placeOrder(limit)).toMatchObject({ state: 'refused' })
    expect(of('privateGetOrder')[0]).toEqual({
      market: 'BTC-EUR',
      clientOrderId: ID,
    })
    given.privateGetOrder = row()
    expect(await account.placeOrder(limit)).toMatchObject({
      state: 'accepted',
      id: ORDER,
    })
    expect(of('privateCreateOrder')).toHaveLength(2)
  }, 30_000)

  it('is told twice when nobody knows whether it was done', async () => {
    const { account, of } = start({
      privateCreateOrder: no(
        109,
        'Unknown error, the operation may have worked',
      ),
      privateGetOrder: row(),
    })
    expect(await account.placeOrder(limit)).toMatchObject({
      state: 'accepted',
      id: ORDER,
    })
    expect(of('privateCreateOrder')).toHaveLength(1)
  }, 30_000)
})

describe('an account at Bitvavo', () => {
  const ends: Array<[name: string, raw: object, expected: object]> = [
    [
      'that filled',
      filled,
      {
        id: ORDER,
        ownId: ID,
        state: 'filled',
        type: 'limit',
        side: 'buy',
        price: '40000',
        size: '0.01',
        filled: '0.01',
        averagePrice: '39999',
        fee: { amount: '0.99', currency: 'EUR' },
        createdAt: AT,
        updatedAt: AT + 1,
      },
    ],
    [
      'whose fee is not known yet',
      {
        ...filled,
        feePaid: '0',
        fills: [part({ settled: false, fee: undefined })],
      },
      { state: 'filled', fee: null },
    ],
    [
      'that got money back',
      { ...filled, feePaid: '-0.02' },
      { fee: { amount: '-0.02', currency: 'EUR' } },
    ],
    [
      'for so much money',
      {
        ...filled,
        orderType: 'market',
        amount: undefined,
        price: undefined,
        amountQuote: '400',
      },
      { type: 'market', price: null, filled: '0.01', averagePrice: '39999' },
    ],
    [
      'that was taken back half way',
      { status: 'canceled', filledAmount: '0.005', filledAmountQuote: '199' },
      { state: 'cancelled', filled: '0.005', averagePrice: '39800' },
    ],
    ['whose time was over', { status: 'expired' }, { state: 'cancelled' }],
    [
      'that was too far from the market',
      {
        status: 'canceled',
        restatementReason: 'cancelOnPlacementPriceProtection',
      },
      { state: 'refused', why: 'The price is too far from the market' },
    ],
    [
      'that was only to wait',
      { status: 'canceled', restatementReason: 'cancelPostOnly' },
      {
        state: 'refused',
        why: 'It would have been filled at once, and it was only to wait',
      },
    ],
  ]
  it.each(ends)('knows an order %s', async (_name, raw, expected) => {
    const { account, of } = start({ privateGetOrder: row(raw) })
    expect(await account.order(btc, { id: ORDER })).toMatchObject(expected)
    expect(of('privateGetOrder')).toEqual([
      { market: 'BTC-EUR', orderId: ORDER },
    ])
  })

  it('has no order that it does not know', async () => {
    const { account } = start()
    expect(await account.order(btc, { ownId: ID })).toBeNull()
  })

  it('lists what is open, and tells a stop from a target', async () => {
    const { account, of } = start({
      privateGetOrdersOpen: [
        row(),
        waiting({ orderId: 'stop' }),
        waiting({ orderId: 'target', triggerPrice: '50000' }),
        waiting({ orderId: 'buys', side: 'buy', triggerPrice: '50000' }),
        waiting({
          orderId: 'named',
          orderType: 'takeProfit',
          market: 'ETH-EUR',
        }),
        row({ orderId: 'gone', market: 'NOPE-EUR' }),
      ],
      getTickerPrice: ({ market: id }) => ({ market: id, price: '45719' }),
    })
    const orders = await account.openOrders()
    const by = new Map(orders.map((each) => [each.id, each]))
    expect([...by.keys()].sort()).toEqual(
      [ORDER, 'stop', 'target', 'buys', 'named'].sort(),
    )
    expect(by.get(ORDER)?.trigger ?? null).toBeNull()
    expect(by.get('stop')).toMatchObject({ trigger: stop, state: 'open' })
    expect(by.get('target')).toMatchObject({ trigger: target })
    expect(by.get('buys')).toMatchObject({
      trigger: { kind: 'stop', price: '50000' },
    })
    expect(by.get('named')).toMatchObject({
      market: { id: 'ETH-EUR' },
      trigger: { kind: 'target' },
    })
    // Once for each pair, and not where the name says it.
    expect(of('getTickerPrice')).toEqual([{ market: 'BTC-EUR' }])
  })

  it('has what is over of one pair at a time', async () => {
    const { account, of } = start({
      privateGetOrders: [
        row({ ...filled, orderId: 'one' }),
        row({ status: 'canceled', orderId: 'two', created: AT + 5 }),
        row({ orderId: 'open' }),
      ],
    })
    const past = await account.pastOrders(btc)
    expect(past.map(({ id, state }) => [id, state])).toEqual([
      ['two', 'cancelled'],
      ['one', 'filled'],
    ])
    expect(of('privateGetOrders')).toEqual([{ market: 'BTC-EUR', limit: 100 }])
  })

  it('cancels an order', async () => {
    const { account, of, given } = start({
      privateCancelOrder: { orderId: ORDER, clientOrderId: ID, operatorId: 1 },
    })
    expect(await account.cancelOrder(btc, ORDER)).toMatchObject({
      state: 'cancelled',
    })
    expect(of('privateCancelOrder')).toEqual([
      { market: 'BTC-EUR', orderId: ORDER, operatorId: 1 },
    ])
    // One that it does not know any more is over.
    given.privateCancelOrder = unknown
    expect(await account.cancelOrder(btc, '77')).toMatchObject({
      state: 'refused',
      error: { message: 'Bitvavo has no such open order' },
    })
  })

  it('shows its money, with what orders hold set aside', async () => {
    const { account } = start({
      privateGetBalance: [
        { symbol: 'EUR', available: '968.80', inOrder: '31.20' },
        { symbol: 'BTC', available: '0.5', inOrder: '0' },
        { symbol: 'ETH', available: '0', inOrder: '0' },
      ],
    })
    expect(await account.balances()).toMatchObject([
      { currency: 'EUR', total: '1000', available: '968.8' },
      { currency: 'BTC', total: '0.5', available: '0.5' },
    ])
  })

  it('finds out whether a key may trade, without an order', async () => {
    const check = (answer: No) =>
      start({ privateCancelOrder: answer }).account.check()
    expect(await check(unknown)).toBeNull()
    expect(await check(no(310, 'This API key does not allow trading'))).toMatch(
      /^This key may only look\. Tick "Trade digital assets"/,
    )
    await expect(
      check(no(307, 'Your IP is not in the whitelist')),
    ).rejects.toMatchObject({ kind: 'key' })
    expect(await check(no(205, 'orderId parameter is invalid.'))).toBeNull()
    // Something else went wrong, which says nothing of the key.
    await expect(
      check(no(105, 'You have exceeded your rate limit')),
    ).rejects.toMatchObject({ kind: 'busy', retryAfterMs: 60_000 })
  })

  it('looks a key over before it is used', () => {
    const { exchange } = start()
    expect(() =>
      exchange.connect({ key: { ...key, apiKey: 'short' } }),
    ).toThrow('A key of Bitvavo has 64 characters')
  })
})

describe('what an account at Bitvavo hears', () => {
  async function listen(answers: Parameters<typeof start>[0] = {}) {
    const all = start(answers)
    const orders: Array<AccountOrder> = []
    const states: Array<{ is: string; error?: unknown }> = []
    all.account.watchOrders(
      (order) => orders.push(order),
      (state) => states.push(state),
    )
    await until(() =>
      states.some(({ is }) => is === 'live' || is === 'refused'),
    )
    const say = (event: string, more: object) =>
      all.net.socket.says({ event, ...more })
    return { ...all, orders, states, say }
  }

  it('is one order from the first news to the last, with its fee', async () => {
    const { orders, say, of } = await listen()
    expect(of('subscribe')).toEqual([
      { channels: [{ name: 'account', markets: '*' }] },
    ])
    const { fills: _fills, feePaid: _paid, feeCurrency: _in, ...told } = row()
    const { fills: __, feePaid: ___, ...over } = filled
    say('order', told)
    say('order', {
      ...told,
      status: 'partiallyFilled',
      filledAmount: '0.004',
      filledAmountQuote: '160',
    })
    // The fill may come before the order that it filled, and after it.
    const { id: fillId, settled: ____, ...each } = part()
    say('fill', {
      ...each,
      fillId,
      orderId: ORDER,
      market: 'BTC-EUR',
      side: 'buy',
    })
    say('order', { ...told, ...over })
    await until(() => orders.at(-1)?.fee != null)
    expect(orders.map(({ state, filled: so }) => [state, so])).toContainEqual([
      'open',
      '0.004',
    ])
    expect(orders.at(-1)).toMatchObject({
      id: ORDER,
      ownId: ID,
      state: 'filled',
      filled: '0.01',
      averagePrice: '39999',
      fee: { amount: '0.99', currency: 'EUR' },
    })
    expect(new Set(orders.map(({ id }) => id)).size).toBe(1)
  })

  it('says why an order was put back', async () => {
    const { orders, say } = await listen()
    say('order', {
      ...row({ status: 'canceled', filledAmount: undefined }),
      restatementReason: 'cancelOnSpreadProtection',
    })
    await until(() => orders.length > 0)
    expect(orders.at(-1)).toMatchObject({
      state: 'refused',
      why: 'Nobody trades anywhere near the last price right now',
    })
  })

  it('says when its key is no good', async () => {
    const { states } = await listen({
      authenticate: no(305, 'No active API key found.'),
    })
    expect(states.at(-1)).toMatchObject({
      is: 'refused',
      error: { kind: 'key' },
    })
    await wait(5)
  })
})
