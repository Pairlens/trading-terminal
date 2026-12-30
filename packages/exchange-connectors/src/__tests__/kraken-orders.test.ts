// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Accounts and orders on Kraken and Kraken Futures. Its messages are the ones
 * of its manual with the numbers of each case, and the signatures are made here
 * a second time.
 */
import { createHash, createHmac } from 'node:crypto'
import { afterEach, describe, expect, it } from 'bun:test'
import { createExchange } from '../core/exchange'
import { kraken } from '../exchanges/kraken'
import { krakenFutures } from '../exchanges/kraken-futures'
import { FakeNet, keptList, until, wait } from './pretend'
import type { Exchange } from '../core/exchange'
import type { Ask, ExchangeFile, Signature } from '../format'
import type { AccountOrder, Key, Market, Order } from '../types'

// The key its manual signs with.
const key = {
  apiKey: 'my-key',
  secret:
    'kQH5HW/8p1uGOVjbgWA7FunAmGO8lsSUXNsu3eow76sz84Q18fWxnyRzBHCd3pd5nE9qa99HAZtuZuj6F1huXg==',
}
const ID = '6d1b345e-2821-40e2-ad83-4ecb18a06876'

const btc: Market = {
  id: 'BTC/USD',
  kind: 'spot',
  base: 'BTC',
  quote: 'USD',
  open: true,
  price: { step: '0.1' },
  size: { step: '0.00000001', min: '0.00006', minWorth: '0.5' },
  contractSize: 1,
  own: { altname: 'XBTUSD', pricePlaces: 1, sizePlaces: 8 },
}
const perp: Market = {
  id: 'PF_XBTUSD',
  kind: 'perp',
  base: 'BTC',
  quote: 'USD',
  settle: 'USD',
  open: true,
  price: { step: '1' },
  size: { step: '0.0001', min: '0.0001', max: '1600' },
  contractSize: 1,
  maxLeverage: 100,
  own: { pricePlaces: 0, sizePlaces: 4 },
}

type Sign = (ask: Ask<unknown>, key: Key, at: number) => Signature
let open: Exchange | null = null
afterEach(() => open?.close())

const said = (result: unknown) => ({ error: [], result })
const no = (...error: Array<string>) => ({ error })
const TXID = 'OUF4EM-FRGI2-MQMWZD'

function start(file: ExchangeFile, { paper = false } = {}) {
  const net = new FakeNet().answer(
    '/GetWebSocketsToken',
    said({ token: 'door-1', expires: 900 }),
  )
  const exchange = createExchange(file, {
    network: net.network,
    paper,
    markets: keptList(file, [file === kraken ? btc : perp], { paper }),
  })
  open = exchange
  /** All that was said on its connections, without the pings. */
  const heard = () =>
    net.sockets.flatMap((socket) =>
      socket.sent
        .map((text) => ({ socket, text, frame: JSON.parse(text) }))
        .filter(({ frame }) => frame.method !== 'ping'),
    )
  const answered = new Set<string>()
  /** Waits for something to be said there and answers it. */
  const reply = async (
    method: string,
    answer: object,
    ...more: Array<object>
  ) => {
    const isIt = ({ text, frame }: { text: string; frame: any }) =>
      frame.method === method && !answered.has(text)
    await until(() => heard().some(isIt))
    const { socket, text, frame } = heard().find(isIt)!
    answered.add(text)
    socket.says(
      {
        method,
        ...(frame.req_id ? { req_id: frame.req_id } : {}),
        time_in: '2026-12-29T23:05:05.982984Z',
        time_out: '2026-12-29T23:05:05.983032Z',
        ...answer,
      },
      ...more,
    )
    return { text, frame, socket }
  }
  return { net, exchange, heard, reply, account: exchange.connect({ key }) }
}

const partsOf = ({
  method,
  url,
  body,
}: {
  method: string
  url: string
  body: string
}): [string, Record<string, unknown>] => {
  const { nonce: _, ...about } = Object.fromEntries(new URLSearchParams(body))
  return [`${method} ${url}`, about]
}
const own = (path: string) => `POST https://api.kraken.com/0/private/${path}`

const spot = {
  id: ID,
  mode: 'live',
  market: btc,
  side: 'buy',
  type: 'limit',
  price: '37500',
  size: { coins: '1.25' },
} as const
const { price: _, ...spotMarket } = { ...spot, type: 'market' } as const
const future = { ...spot, market: perp } as const
const { price: __, ...futureMarket } = { ...future, type: 'market' } as const
const stop = { kind: 'stop', price: '29000' } as const
const target = { kind: 'target', price: '52000' } as const

/** An order as its manual shows one. */
const raw = ({ descr = {}, ...more }: Record<string, any> = {}) => ({
  refid: null,
  userref: 0,
  cl_ord_id: ID,
  status: 'open',
  opentm: 1688666559.8974,
  starttm: 0,
  expiretm: 0,
  descr: {
    pair: 'XBTUSD',
    type: 'buy',
    ordertype: 'limit',
    price: '30010.0',
    price2: '0',
    leverage: 'none',
    order: 'buy 1.25000000 XBTUSD @ limit 30010.0',
    close: '',
    ...descr,
  },
  vol: '1.25000000',
  vol_exec: '0.37500000',
  cost: '11253.7',
  fee: '28.13425',
  price: '30009.9',
  stopprice: '0.00000',
  limitprice: '0.00000',
  misc: '',
  oflags: 'fciq',
  ...more,
})

describe('an order on Kraken', () => {
  const plain = {
    ordertype: 'limit',
    type: 'buy',
    volume: '1.25',
    pair: 'BTC/USD',
    cl_ord_id: ID,
  }
  const cases: Array<[string, object, object]> = [
    ['a limit', spot, { ...plain, price: '37500' }],
    [
      'post only',
      { ...spot, postOnly: true },
      { ...plain, price: '37500', oflags: 'post' },
    ],
    [
      'a purchase at market, in coins',
      spotMarket,
      { ...plain, ordertype: 'market' },
    ],
    [
      'a purchase at market, for money',
      { ...spotMarket, size: { money: '250' } },
      { ...plain, ordertype: 'market', volume: '250', oflags: 'viqc' },
    ],
    [
      'a stop',
      { ...spotMarket, side: 'sell', trigger: stop },
      {
        ...plain,
        ordertype: 'stop-loss',
        type: 'sell',
        price: '29000',
        trigger: 'last',
      },
    ],
    [
      'a target with a price of its own',
      { ...spot, side: 'sell', price: '51900', trigger: target },
      {
        ...plain,
        ordertype: 'take-profit-limit',
        type: 'sell',
        price: '52000',
        price2: '51900',
        trigger: 'last',
      },
    ],
  ]
  for (const [name, order, wanted] of cases) {
    it(`is sent as it was asked for: ${name}`, async () => {
      const { net, account } = start(kraken)
      net.answer('/AddOrder', said({ descr: { order: '...' }, txid: [TXID] }))
      expect(await account.placeOrder(order as Order)).toMatchObject({
        state: 'accepted',
        id: TXID,
      })
      expect(net.sent.map(partsOf)).toEqual([
        [own('AddOrder'), wanted as never],
      ])
    })

    it(`is only looked over on paper: ${name}`, async () => {
      const { net, account } = start(kraken, { paper: true })
      net.answer('/AddOrder', said({ descr: { order: '...' } }))
      const answer = await account.placeOrder({
        ...order,
        mode: 'paper',
      } as Order)
      expect(answer).toMatchObject({ state: 'checked' })
      expect(net.sent.map(partsOf)).toEqual([
        [own('AddOrder'), { ...wanted, validate: 'true' }],
      ])
    })
  }

  it('is signed the way its manual says', () => {
    const sign = kraken.account!.sign as Sign
    const ask = {
      to: 'https://api.kraken.com/0/private/AddOrder',
      body: 'ordertype=limit&pair=XBTUSD&price=37500&type=buy&volume=1.25',
      read: () => {},
    }
    expect(sign(ask, key, 1616492376594)).toEqual({
      to: ask.to,
      body: `nonce=1616492376594&${ask.body}`,
      headers: {
        'API-Key': 'my-key',
        'API-Sign':
          '4/dpxb3iT4tp/ZCVEwSnEsLxx0bqyhLpdfOpc6fn7OR8+UClSV5n9E6aSS8MPtnRfp32bAb0nmbRn6H8ndwLUQ==',
      },
    })
  })

  it('is signed as it leaves, and says nothing of us', async () => {
    const { net, account } = start(kraken)
    net.answer('/AddOrder', said({ txid: [TXID] }))
    await account.placeOrder(spot)
    const [{ url, body, headers }] = net.sent
    const nonce = new URLSearchParams(body).get('nonce')
    const inner = createHash('sha256').update(`${nonce}${body}`).digest()
    expect(headers).toEqual({
      'Content-Type': 'application/x-www-form-urlencoded',
      'API-Key': 'my-key',
      'API-Sign': createHmac('sha512', Buffer.from(key.secret, 'base64'))
        .update(Buffer.concat([Buffer.from(new URL(url).pathname), inner]))
        .digest('base64'),
    })
  })

  it('waits for nobody, and what only reads goes one after the other', async () => {
    const { net, account } = start(kraken)
    let inside = 0
    let most = 0
    const slowly = (result: unknown) => async () => {
      most = Math.max(most, ++inside)
      await wait(5)
      inside--
      return said(result)
    }
    net.answer('/BalanceEx', slowly({}))
    await Promise.all([1, 2, 3].map(() => account.balances()))
    expect(most).toBe(1)
    net.answer('/AddOrder', slowly({ txid: [TXID] }))
    await Promise.all([account.placeOrder(spot), account.placeOrder(spot)])
    expect(most).toBe(2)
    const numbers = net.sent.map(({ body }) =>
      Number(new URLSearchParams(body).get('nonce')),
    )
    expect(numbers).toEqual([...numbers].sort((one, two) => one - two))
    expect(new Set(numbers).size).toBe(5)
  })

  it('goes out again when its number came too late', async () => {
    const { net, account } = start(kraken)
    net.answer('/AddOrder', no('EAPI:Invalid nonce'), said({ txid: [TXID] }))
    expect(await account.placeOrder(spot)).toMatchObject({ state: 'accepted' })
    expect(net.sent).toHaveLength(2)
  })

  it('goes nowhere when Kraken would not do what it says', async () => {
    const { net, account } = start(kraken)
    const orders: Array<[object, string]> = [
      [{ ...spot, size: { money: '100' } }, 'no size in money'],
      [
        { ...spotMarket, side: 'sell', size: { money: '100' } },
        'no size in money',
      ],
      [{ ...spot, exits: { stop: '29000' } }, 'no stop or target along'],
      [{ ...spot, reduceOnly: true }, 'spot has none'],
      [{ ...spot, size: { coins: '0.000000001' } }, 'steps of 0.00000001'],
      [{ ...spot, mode: 'paper' }, 'paper'],
    ]
    for (const [order, words] of orders) {
      const answer = await account.placeOrder(order as Order)
      expect(answer.state).toBe('refused')
      if (answer.state !== 'refused') continue
      expect(answer.error.message).toContain(words)
    }
    expect(net.sent).toEqual([])
  })

  it('says why Kraken said no, without its codes', async () => {
    const cases: Array<[string, object]> = [
      ['EOrder:Insufficient funds', { said: 'Insufficient funds' }],
      ['EGeneral:Permission denied', { kind: 'key' }],
      ['EAPI:Invalid key', { kind: 'key', said: 'Invalid key' }],
      ['EOrder:Rate limit exceeded', { kind: 'busy' }],
    ]
    for (const [words, error] of cases) {
      const { net, account, exchange } = start(kraken)
      net.answer('/AddOrder', no(words))
      expect(await account.placeOrder(spot)).toMatchObject({
        state: 'refused',
        error,
      })
      exchange.close()
    }
  })

  it('is looked for when Kraken does not know whether it took it', async () => {
    const { net, account } = start(kraken)
    net
      .answer('/AddOrder', no('EService:Deadline elapsed'))
      .answer('/OpenOrders', said({ open: {} }))
      .answer('/ClosedOrders', said({ closed: { [TXID]: raw() }, count: 1 }))
    expect(await account.placeOrder(spot)).toMatchObject({
      state: 'accepted',
      id: TXID,
    })
    expect(net.sent.slice(1, 3).map(partsOf)).toEqual([
      [own('OpenOrders'), { cl_ord_id: ID }],
      [own('ClosedOrders'), { cl_ord_id: ID }],
    ])
  })

  it('has an id that Kraken keeps as it is', async () => {
    const { net, account } = start(kraken)
    net.answer('/AddOrder', said({ txid: [TXID] }))
    await account.placeOrder({ ...spot, id: 'bot 7, bar 1798585505' })
    await account.placeOrder({ ...spot, id: 'bot 7, bar 1798585505' })
    const [one, two] = net.sent.map((each) => partsOf(each)[1].cl_ord_id)
    expect(one).toMatch(
      /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/,
    )
    expect(two).toBe(one)
  })
})

describe('an account on Kraken', () => {
  it('names what its key may not do', async () => {
    const { net, account } = start(kraken)
    net.answer(
      '/GetApiKeyInfo',
      said({ api_key_name: 'mine', permissions: ['query-funds'] }),
    )
    expect(await account.check()).toContain(
      'Switch on "Query open orders & trades" for it',
    )
    net.answer(
      '/GetApiKeyInfo',
      said({ permissions: ['query-funds', 'query-open-trades'] }),
    )
    expect(await account.check()).toBeNull()
  })

  it('is left alone with a key that does not exist, or Kraken locks out the good ones too', async () => {
    const { net, account } = start(kraken)
    net.answer('/BalanceEx', no('EAPI:Invalid key'))
    await expect(account.balances()).rejects.toMatchObject({
      said: 'Invalid key',
    })
    const asked = net.sent.length
    await expect(account.balances()).rejects.toMatchObject({
      said: 'Invalid key',
    })
    expect(await account.placeOrder(spot)).toMatchObject({
      state: 'refused',
      error: { kind: 'key', said: 'Invalid key' },
    })
    expect(net.sent).toHaveLength(asked)
  })

  it('is asked again with a key that may not do something yet', async () => {
    const { net, account } = start(kraken)
    net.answer(
      '/BalanceEx',
      no('EGeneral:Permission denied'),
      said({ USD: { balance: '25', hold_trade: '0' } }),
    )
    await expect(account.balances()).rejects.toMatchObject({
      said: 'Permission denied',
    })
    expect(await account.balances()).toHaveLength(1)
  })

  it('does not go out with half of a key', () => {
    const { net, exchange } = start(kraken)
    expect(() =>
      exchange.connect({ key: { ...key, secret: 'my-key!' } }),
    ).toThrow('no secret of Kraken')
    expect(net.sent).toEqual([])
  })

  it('reads its orders, wherever their prices are', async () => {
    const { net, account } = start(kraken)
    const waiting = raw({
      descr: {
        type: 'sell',
        ordertype: 'stop-loss-limit',
        price: '29000.0',
        price2: '28990.0',
      },
      vol_exec: '0',
      fee: '0.00000',
      price: '0.00000',
    })
    const trailing = raw({
      descr: { type: 'sell', ordertype: 'trailing-stop', price: '+5.0000%' },
      stopprice: '45600.0',
      vol_exec: '0',
      fee: '0.00000',
      price: '0.00000',
    })
    net.answer(
      '/OpenOrders',
      said({ open: { A: raw(), B: waiting, C: trailing } }),
    )
    const all = await account.openOrders()
    const by = new Map(all.map((each) => [each.id, each]))
    expect(by.get('A')).toMatchObject({
      ownId: ID,
      market: { id: 'BTC/USD' },
      side: 'buy',
      type: 'limit',
      price: '30010',
      trigger: null,
      size: '1.25',
      filled: '0.375',
      averagePrice: '30009.9',
      // It says the amount, and that is in what the pair is priced in.
      fee: { amount: '28.13425', currency: 'USD' },
      state: 'open',
      createdAt: 1_688_666_559_897,
    })
    expect(by.get('B')).toMatchObject({
      type: 'limit',
      price: '28990',
      trigger: { kind: 'stop', price: '29000' },
      averagePrice: null,
      fee: null,
    })
    expect(by.get('C')).toMatchObject({
      type: 'market',
      price: null,
      trigger: { kind: 'stop', price: '45600' },
    })
  })

  it('knows what became of the ones that ended', async () => {
    const { net, account } = start(kraken)
    const ended = (status: string, more: object = {}) =>
      raw({ status, closetm: 1688666600.5, ...more })
    net.answer(
      '/ClosedOrders',
      said({
        count: 4,
        closed: {
          A: ended('closed', {
            descr: { ordertype: 'market', price: '0' },
            oflags: 'fciq,viqc',
            vol: '250.00000000',
            vol_exec: '0.00833056',
          }),
          B: ended('canceled', { reason: 'User requested', vol_exec: '0' }),
          C: ended('canceled', { reason: 'Insufficient margin' }),
          D: ended('expired'),
        },
      }),
    )
    const by = new Map(
      (await account.pastOrders()).map((each) => [each.id, each]),
    )
    // Bought for 250 dollars: its size is what that was in coins.
    expect(by.get('A')).toMatchObject({
      state: 'filled',
      type: 'market',
      size: '0.00833056',
      filled: '0.00833056',
      updatedAt: 1_688_666_600_500,
    })
    expect(by.get('B')).toMatchObject({ state: 'cancelled', why: null })
    expect(by.get('C')).toMatchObject({
      state: 'cancelled',
      why: 'Insufficient margin',
    })
    expect(by.get('D')).toMatchObject({ state: 'cancelled' })
  })

  it('takes an order back by its number', async () => {
    const { net, account } = start(kraken)
    net.answer('/CancelOrder', said({ count: 1 }))
    expect(await account.cancelOrder(btc, TXID)).toEqual({ state: 'cancelled' })
    expect(net.sent.map(partsOf)).toEqual([
      [own('CancelOrder'), { txid: TXID }],
    ])
    net
      .answer('/CancelOrder', no('EOrder:Unknown order'))
      .answer('/QueryOrders', said({ [TXID]: raw({ status: 'closed' }) }))
    expect(await account.cancelOrder(btc, TXID)).toMatchObject({
      state: 'refused',
      error: { kind: 'gone' },
    })
  })

  it('has its money by the names everybody knows', async () => {
    const { net, account } = start(kraken)
    const money = (balance: string, hold_trade = '0', more: object = {}) => ({
      balance,
      hold_trade,
      ...more,
    })
    net.answer(
      '/BalanceEx',
      said({
        ZUSD: money('25435.21', '8249.76'),
        'USD.F': money('100.0', '0.5'),
        XXBT: money('1.2435', '0.8423'),
        'XBT.M': money('0.5'),
        XXDG: money('10'),
        // Two that only look like the old names.
        XION: money('3'),
        ZETA: money('4'),
        // The one from before 2022, and the one that has its name since.
        LUNA: money('6'),
        LUNA2: money('7'),
        SOL: money('0.0000000000'),
        KFEE: money('0', '0'),
        EUR: money('0', '0', { credit: '10', credit_used: '2' }),
        USDT: money('5', '9'),
      }),
    )
    const all = await account.balances()
    expect(
      Object.fromEntries(
        all.map(({ currency, total, available }) => [
          currency,
          [total, available],
        ]),
      ),
    ).toEqual({
      USD: ['25535.21', '17284.95'],
      BTC: ['1.2435', '0.4012'],
      'BTC.M': ['0.5', '0.5'],
      DOGE: ['10', '10'],
      XION: ['3', '3'],
      ZETA: ['4', '4'],
      LUNC: ['6', '6'],
      LUNA: ['7', '7'],
      USDT: ['5', '0'],
    })
  })

  it('hears of its orders as they change', async () => {
    const { net, account, reply } = start(kraken)
    net.answer('/OpenOrders', said({ open: {} }))
    net.answer('/ClosedOrders', said({ closed: {} }))
    const news: Array<AccountOrder> = []
    const states: Array<string> = []
    account.watchOrders(
      (each) => news.push(each),
      ({ is }) => states.push(is),
    )
    const channel = 'executions'
    const { frame, socket } = await reply(
      'subscribe',
      { success: true, result: { channel, snap_orders: true } },
      { channel, type: 'snapshot', data: [], sequence: 1 },
    )
    expect(socket.url).toBe('wss://ws-auth.kraken.com/v2')
    expect(frame).toEqual({
      method: 'subscribe',
      params: {
        channel,
        snap_orders: true,
        snap_trades: false,
        token: 'door-1',
      },
    })
    await until(() => states.includes('live'))
    const id = 'OK4GJX-KSTLS-7DZZO5'
    const tell = (data: object) =>
      socket.says({
        channel,
        type: 'update',
        data: [{ order_id: id, ...data }],
      })
    tell({
      symbol: 'BTC/USD',
      order_qty: 0.005,
      cum_cost: 0,
      time_in_force: 'GTC',
      exec_type: 'pending_new',
      side: 'sell',
      order_type: 'limit',
      limit_price: 26500,
      order_status: 'pending_new',
      timestamp: '2023-09-22T10:33:05.709950Z',
    })
    tell({
      exec_type: 'new',
      order_status: 'new',
      timestamp: '2023-09-22T10:33:05.709982Z',
    })
    tell({
      exec_id: 'TGBB7L-HT5LX-J3BZ4A',
      exec_type: 'trade',
      trade_id: 62887576,
      symbol: 'BTC/USD',
      side: 'sell',
      last_qty: 0.005,
      last_price: 26599.9,
      cost: 132.9995,
      order_type: 'limit',
      order_status: 'partially_filled',
      cum_qty: 0.005,
      avg_price: 26599.9,
      fees: [{ asset: 'USD', qty: 0.3458 }],
      timestamp: '2023-09-22T10:33:05.709993Z',
    })
    tell({
      exec_type: 'filled',
      order_status: 'filled',
      timestamp: '2023-09-22T10:33:05.710000Z',
    })
    await until(() => news.some(({ state }) => state === 'filled'))
    expect(news[0]).toMatchObject({
      id,
      side: 'sell',
      price: '26500',
      size: '0.005',
      state: 'open',
    })
    expect(news.at(-1)!).toMatchObject({
      id,
      market: { id: 'BTC/USD' },
      price: '26500',
      size: '0.005',
      filled: '0.005',
      averagePrice: '26599.9',
      fee: { amount: '0.3458', currency: 'USD' },
      state: 'filled',
    })
  })

  it('has nothing on paper but its money', async () => {
    const { net, account } = start(kraken, { paper: true })
    net.answer('/BalanceEx', said({ ZUSD: { balance: '5', hold_trade: '0' } }))
    const states: Array<string> = []
    account.watchOrders(
      () => {},
      ({ is }) => states.push(is),
    )
    await until(() => states.includes('live'))
    expect(await account.openOrders()).toEqual([])
    expect(await account.pastOrders()).toEqual([])
    expect(await account.order(btc, { id: TXID })).toBeNull()
    expect(await account.cancelOrder(btc, TXID)).toMatchObject({
      state: 'refused',
      error: { message: expect.stringContaining('keeps no orders on paper') },
    })
    expect(await account.balances()).toMatchObject([{ currency: 'USD' }])
    expect(net.sent.map(({ url }) => url)).toEqual([
      'https://api.kraken.com/0/private/BalanceEx',
    ])
    expect(net.sockets).toEqual([])
  })
})

const FUTURES = { asset_class: 'derivatives' }

describe('an order on Kraken Futures', () => {
  const plain = {
    ...FUTURES,
    order_type: 'limit',
    side: 'buy',
    order_qty: 1.25,
    symbol: 'PF_XBTUSD',
    reduce_only: false,
    cl_ord_id: ID,
    token: 'door-1',
  }
  const closing = { ...futureMarket, side: 'sell', reduceOnly: true } as const
  const cases: Array<[string, object, object]> = [
    ['a limit', future, { ...plain, limit_price: 37500, time_in_force: 'gtc' }],
    [
      'post only',
      { ...future, postOnly: true },
      { ...plain, limit_price: 37500, time_in_force: 'gtc', post_only: true },
    ],
    [
      'at market, to close',
      closing,
      { ...plain, side: 'sell', order_type: 'market', reduce_only: true },
    ],
    [
      'a stop that closes',
      { ...closing, trigger: stop },
      {
        ...plain,
        side: 'sell',
        order_type: 'stop-loss',
        reduce_only: true,
        triggers: { reference: 'last', price: 29000, price_type: 'static' },
      },
    ],
    [
      'a target with a price of its own',
      { ...closing, type: 'limit', price: '51900', trigger: target },
      {
        ...plain,
        side: 'sell',
        order_type: 'take-profit-limit',
        limit_price: 51900,
        time_in_force: 'gtc',
        reduce_only: true,
        triggers: { reference: 'last', price: 52000, price_type: 'static' },
      },
    ],
  ]
  for (const [name, order, wanted] of cases) {
    it(`is sent as it was asked for: ${name}`, async () => {
      const { net, account, reply } = start(krakenFutures)
      const placed = account.placeOrder(order as Order)
      const { frame, socket } = await reply('add_order', {
        success: true,
        result: { order_id: TXID, cl_ord_id: ID },
      })
      expect(await placed).toMatchObject({ state: 'accepted', id: TXID })
      expect(frame).toEqual({
        method: 'add_order',
        params: wanted,
        req_id: expect.any(Number),
      })
      expect(socket.url).toBe('wss://uws.kraken.com/v2/private')
      expect(net.asked).toEqual([
        'https://api.kraken.com/0/private/GetWebSocketsToken',
      ])
    })

    it(`is only looked over on paper: ${name}`, async () => {
      const { account, reply, heard } = start(krakenFutures, { paper: true })
      const placed = account.placeOrder({ ...order, mode: 'paper' } as Order)
      const { frame } = await reply('add_order', { success: true, result: {} })
      expect(await placed).toMatchObject({ state: 'checked' })
      expect(frame.params).toEqual({ ...wanted, validate: true })
      expect(heard()).toHaveLength(1)
    })
  }

  it('has the very digits it was asked with', async () => {
    const { net, account, reply } = start(krakenFutures)
    const tiny = {
      ...future,
      market: {
        ...perp,
        price: { step: '0.0000000001' },
        size: { step: '1000' },
      },
      price: '0.0000037655',
      size: { coins: '2376549000' },
    }
    // The size of a market is the one its list says.
    expect(net.sent).toEqual([])
    const placed = account.placeOrder(tiny)
    const { text } = await reply('add_order', {
      success: true,
      result: { order_id: TXID },
    })
    await placed
    expect(text).toContain('"order_qty":2376549000,')
    expect(text).toContain('"limit_price":0.0000037655,')
  })

  it('says why Kraken said no', async () => {
    const { account, reply } = start(krakenFutures)
    const placed = account.placeOrder(future)
    await reply('add_order', {
      success: false,
      error: 'EOrder:Insufficient initial margin',
    })
    expect(await placed).toMatchObject({
      state: 'refused',
      error: { said: 'Insufficient initial margin' },
    })
  })

  it('is looked for when its answer got lost', async () => {
    const { account, reply } = start(krakenFutures)
    const placed = account.placeOrder(future)
    const { socket } = await reply('add_order', {
      success: false,
      error: 'EService:Deadline elapsed',
    })
    const channel = 'executions'
    const { frame, socket: look } = await reply(
      'subscribe',
      { success: true, result: { channel } },
      {
        channel,
        ...FUTURES,
        type: 'snapshot',
        data: [
          {
            order_id: 'theirs',
            cl_ord_id: ID,
            exec_type: 'new',
            order_status: 'new',
            symbol: 'PF_XBTUSD',
            side: 'buy',
            order_type: 'limit',
            limit_price: 37500,
            order_qty: 1.25,
            cum_qty: 0,
            timestamp: '2024-03-31T15:46:39.000000Z',
          },
        ],
        sequence: 1,
      },
    )
    expect(await placed).toMatchObject({ state: 'accepted', id: 'theirs' })
    // One connection hears of each thing once, so this is another one.
    expect(look).not.toBe(socket)
    expect(frame.params).toEqual({
      channel,
      ...FUTURES,
      snap_orders: true,
      snap_trades: true,
      token: 'door-1',
    })
  })
})

describe('an account on Kraken Futures', () => {
  it('needs a key that opens the connection', async () => {
    const { net, account } = start(krakenFutures)
    net.answer(
      '/GetApiKeyInfo',
      said({ permissions: ['query-funds', 'query-open-trades'] }),
    )
    expect(await account.check()).toContain('Switch on "WebSocket interface"')
  })

  it('has its positions, long and short', async () => {
    const { account, reply } = start(krakenFutures)
    const asked = account.positions()
    const common = { index_price: 29900.47, pnl_currency: 'USD' }
    const { frame } = await reply(
      'subscribe',
      { success: true, result: { channel: 'positions', with_margin: true } },
      {
        channel: 'positions',
        data: {
          time: '2023-10-16T13:18:35.318297123Z',
          futures: [
            {
              ...common,
              tradeable: 'PF_XBTUSD',
              size: -0.04,
              entry_price: 26911.75,
              mark_price: 29900.8,
              pnl: -119.562,
              initial_margin: 21.5294,
              maintenance_margin: 10.7647,
              liquidation_threshold: 39572.8,
              effective_leverage: 0.3186,
              max_fixed_leverage: 50,
            },
            { ...common, tradeable: 'PF_ETHUSD', size: 0, entry_price: 0 },
          ],
          options: [],
        },
      },
    )
    expect(frame.params).toEqual({
      channel: 'positions',
      ...FUTURES,
      with_margin: true,
      token: 'door-1',
    })
    expect(await asked).toEqual([
      expect.objectContaining({
        market: expect.objectContaining({ id: 'PF_XBTUSD' }),
        side: 'short',
        size: 0.04,
        entry: 26911.75,
        mark: 29900.8,
        liquidation: 39572.8,
        leverage: 50,
        isolated: true,
        profit: -119.562,
        margin: 21.5294,
        maintenance: 10.7647,
      }),
    ])
  })

  it('has its money in dollars, whatever it is made of', async () => {
    const { account, reply } = start(krakenFutures)
    const asked = account.balances()
    await reply(
      'subscribe',
      { success: true, result: { channel: 'margin' } },
      { channel: 'margin', type: 'single_collateral', data: { wallets: [] } },
      {
        channel: 'margin',
        type: 'multi_collateral',
        data: {
          balance_value: 20411.303,
          portfolio_value: 20601.9604,
          margin_equity: 20579.0845,
          available_margin: 19536.1345,
          isolated: [],
        },
      },
    )
    expect(await asked).toEqual([
      { currency: 'USD', total: '20601.9604', available: '19536.1345' },
    ])
  })

  it('throws when Kraken cannot say, and never says there is nothing', async () => {
    const { account, reply } = start(krakenFutures)
    const asked = account.positions()
    await reply('subscribe', {
      success: false,
      result: { channel: 'positions' },
      error: 'margin_unavailable',
    })
    await expect(asked).rejects.toMatchObject({ kind: 'network' })
  })

  it('gives a position leverage of its own, and says so', async () => {
    const { account, reply } = start(krakenFutures)
    const asked = account.setLeverage(perp, 5)
    const { frame } = await reply('set_preference', {
      success: true,
      result: { leverage_mode: { symbol: 'PF_XBTUSD', max_leverage: 5 } },
    })
    await asked
    expect(frame.params).toEqual({
      ...FUTURES,
      leverage_mode: { symbol: 'PF_XBTUSD', max_leverage: 5 },
      token: 'door-1',
    })
    await expect(
      account.setLeverage(perp, 5, { isolated: false }),
    ).rejects.toThrow('has no leverage of its own')
  })

  it('makes orders that ended out of the last trades', async () => {
    const { account, reply } = start(krakenFutures)
    const asked = account.pastOrders()
    const channel = 'executions'
    const trade = (id: string, at: string, more: object) => ({
      exec_type: 'trade',
      exec_id: `${id}-${at}`,
      order_id: id,
      symbol: 'PF_XBTUSD',
      side: 'buy',
      order_type: 'limit',
      limit_price: 50000,
      order_qty: 0.8,
      timestamp: `2024-03-31T15:46:${at}.000000Z`,
      ...more,
    })
    await reply(
      'subscribe',
      { success: true, result: { channel } },
      {
        channel,
        type: 'snapshot',
        data: [
          {
            order_id: 'open',
            exec_type: 'new',
            order_status: 'partially_filled',
            symbol: 'PF_XBTUSD',
            side: 'buy',
            order_type: 'limit',
            limit_price: 50000,
            order_qty: 0.8,
            cum_qty: 0.1,
            timestamp: '2024-03-31T15:46:39.000000Z',
          },
          trade('open', '39', {
            order_status: 'partially_filled',
            last_qty: 0.1,
            last_price: 50000,
            cum_qty: 0.1,
            fees: [{ asset: 'USD', qty: 1 }],
          }),
          trade('done', '40', {
            order_status: 'partially_filled',
            last_qty: 0.5,
            last_price: 50000,
            cum_qty: 0.5,
            fees: [{ asset: 'USD', qty: 1.25 }],
          }),
          trade('done', '41', {
            order_status: 'filled',
            last_qty: 0.3,
            last_price: 49920,
            cum_qty: 0.8,
            fees: [{ asset: 'USD', qty: 0.75 }],
          }),
          // It is not open, and it never got the rest: somebody took it back.
          trade('half', '42', {
            order_status: 'partially_filled',
            last_qty: 0.2,
            last_price: 49900,
            // And the first of its trades is too long ago to be told of.
            cum_qty: 0.4,
            fees: [{ asset: 'USD', qty: 0.5 }],
          }),
        ],
        sequence: 1,
      },
    )
    const by = new Map((await asked).map((each) => [each.id, each]))
    expect([...by.keys()].sort()).toEqual(['done', 'half'])
    expect(by.get('done')).toMatchObject({
      state: 'filled',
      size: '0.8',
      filled: '0.8',
      averagePrice: '49970',
      fee: { amount: '2', currency: 'USD' },
    })
    expect(by.get('half')).toMatchObject({
      state: 'cancelled',
      filled: '0.4',
      averagePrice: null,
      fee: null,
    })
  })
})
