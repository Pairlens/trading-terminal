// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Accounts and orders on ByBit and ByBit Futures. Its messages are the ones of
 * its manual with the numbers of each case, and the signatures are made here a
 * second time.
 */
import { createHmac } from 'node:crypto'
import { afterEach, describe, expect, it } from 'bun:test'
import { createExchange } from '../core/exchange'
import { bybit } from '../exchanges/bybit'
import { bybitFutures } from '../exchanges/bybit-futures'
import { FakeNet, keptList, until } from './pretend'
import type { Exchange } from '../core/exchange'
import type { AccountOrder, Market, Order } from '../types'

const T = 1_798_570_000_000
const key = { apiKey: 'my-key', secret: 'my-secret' }

const btc: Market = {
  id: 'BTCUSDT',
  kind: 'spot',
  base: 'BTC',
  quote: 'USDT',
  open: true,
  price: { step: '0.1' },
  size: { step: '0.000001', min: '0.00001', max: '300', minWorth: '5' },
  contractSize: 1,
}
const perp: Market = {
  ...btc,
  kind: 'perp',
  settle: 'USDT',
  size: { step: '0.001', min: '0.001', max: '1500', minWorth: '5' },
  maxLeverage: 150,
}

let open: Exchange | null = null
afterEach(() => open?.close())

const said = (result: unknown = {}) => ({
  retCode: 0,
  retMsg: 'OK',
  result,
  retExtInfo: {},
  time: T,
})
const list = (...all: Array<unknown>) => said({ list: all, nextPageCursor: '' })
const no = (retCode: number, retMsg: string) => ({ ...said(), retCode, retMsg })

function start(
  file: typeof bybit,
  { paper = false, region = 'AR', uta = 1 } = {},
) {
  const net = new FakeNet().answer('/user/query-api', said({ uta }))
  const exchange = createExchange(file, {
    network: net.network,
    paper,
    region,
    markets: keptList(file, [file === bybit ? btc : perp], { paper, region }),
  })
  open = exchange
  return { net, exchange, account: exchange.connect({ key }) }
}

/** What was asked for, a body and an address alike. */
const partsOf = ({
  method,
  url,
  body,
}: {
  method: string
  url: string
  body: string
}): [string, Record<string, unknown>] => {
  const { host, pathname, searchParams } = new URL(url)
  return [
    `${method} ${host}${pathname}`,
    body ? JSON.parse(body) : Object.fromEntries(searchParams),
  ]
}
const isAboutKey = ({ url }: { url: string }) => url.includes('query-api')

const spot = {
  id: 'mine-1',
  mode: 'live',
  market: btc,
  side: 'buy',
  type: 'limit',
  price: '48000',
  size: { coins: '0.0123' },
} as const
const { price: _, ...spotMarket } = { ...spot, type: 'market' } as const
const future = { ...spot, market: perp, size: { coins: '0.5' } } as const
const { price: __, ...futureMarket } = { ...future, type: 'market' } as const
const stop = { kind: 'stop', price: '45000' } as const
const target = { kind: 'target', price: '52000' } as const

/** An order as its manual shows one. */
const raw = (more: object = {}) => ({
  symbol: 'BTCUSDT',
  orderId: '1523347543495541248',
  orderLinkId: 'mine-1',
  side: 'Buy',
  orderType: 'Limit',
  marketUnit: '',
  cancelType: 'UNKNOWN',
  price: '48000.0',
  qty: '0.012300',
  timeInForce: 'GTC',
  orderStatus: 'New',
  basePrice: '48100.00',
  reduceOnly: false,
  leavesQty: '0.012300',
  leavesValue: '590.4',
  cumExecQty: '0.000000',
  cumExecValue: '0',
  avgPrice: '',
  cumExecFee: '0',
  cumFeeDetail: {},
  createdTime: String(T),
  updatedTime: String(T),
  rejectReason: 'EC_NoError',
  stopOrderType: '',
  tpslMode: '',
  triggerPrice: '0.0',
  triggerDirection: 0,
  closeOnTrigger: false,
  ...more,
})
/** And one of a future that waits. */
const waiting = (more: object = {}) => {
  const { basePrice: ___, ...rest } = raw()
  return {
    ...rest,
    lastPriceOnCreated: '48091.7',
    orderType: 'Market',
    side: 'Sell',
    price: '0',
    qty: '0.500',
    orderStatus: 'Untriggered',
    stopOrderType: 'Stop',
    triggerPrice: '45000',
    triggerDirection: 2,
    reduceOnly: true,
    ...more,
  }
}

describe('an order on ByBit', () => {
  const plain = {
    category: 'spot',
    symbol: 'BTCUSDT',
    side: 'Buy',
    qty: '0.0123',
    orderLinkId: 'mine-1',
  }
  const cases: Array<[string, object, object]> = [
    [
      'a limit',
      spot,
      { ...plain, orderType: 'Limit', price: '48000', timeInForce: 'GTC' },
    ],
    [
      'post only',
      { ...spot, postOnly: true },
      { ...plain, orderType: 'Limit', price: '48000', timeInForce: 'PostOnly' },
    ],
    [
      'a purchase at market, in coins',
      spotMarket,
      { ...plain, orderType: 'Market', marketUnit: 'baseCoin' },
    ],
    [
      'a purchase at market, for money',
      { ...spotMarket, size: { money: '250' } },
      {
        ...plain,
        orderType: 'Market',
        qty: '250',
        marketUnit: 'quoteCoin',
      },
    ],
    [
      'a stop',
      { ...spotMarket, side: 'sell', trigger: stop },
      {
        ...plain,
        side: 'Sell',
        orderType: 'Market',
        marketUnit: 'baseCoin',
        triggerPrice: '45000',
        triggerDirection: 2,
        orderFilter: 'tpslOrder',
      },
    ],
    [
      'a target with a price of its own',
      { ...spot, side: 'sell', price: '51900', trigger: target },
      {
        ...plain,
        side: 'Sell',
        orderType: 'Limit',
        price: '51900',
        timeInForce: 'GTC',
        triggerPrice: '52000',
        triggerDirection: 1,
        orderFilter: 'tpslOrder',
      },
    ],
    [
      'a limit with a stop and a target along',
      { ...spot, exits: { stop: '45000', target: '52000' } },
      {
        ...plain,
        orderType: 'Limit',
        price: '48000',
        timeInForce: 'GTC',
        takeProfit: '52000',
        tpOrderType: 'Market',
        stopLoss: '45000',
        slOrderType: 'Market',
      },
    ],
  ]
  for (const [name, order, wanted] of cases) {
    it(`is sent as it was asked for: ${name}`, async () => {
      const { net, account } = start(bybit)
      net.answer('POST', said({ orderId: '77', orderLinkId: 'mine-1' }))
      const answer = await account.placeOrder(order as Order)
      expect(answer).toMatchObject({ state: 'accepted', id: '77' })
      const sent = net.sent.filter((each) => !isAboutKey(each))
      expect(sent.map(partsOf)).toEqual([
        ['POST api.bybit.com/v5/order/create', wanted as never],
      ])
    })
  }

  it('is signed the way its manual says, and says nothing of us', async () => {
    const { net, account } = start(bybit)
    net.answer('POST', said({ orderId: '77' })).answer('GET', list())
    await account.placeOrder(spot)
    await account.pastOrders()
    const post = net.sent[0]
    const get = net.sent.find(({ url }) => url.includes('orderStatus='))!
    expect(get.url).toEndWith(
      '/v5/order/history?category=spot&orderStatus=Cancelled,Rejected,Deactivated&limit=50',
    )
    for (const { headers, body, url } of [post, get]) {
      const at = headers['X-BAPI-TIMESTAMP']
      const text = body || url.split('?')[1]
      expect(headers).toEqual({
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        'X-BAPI-API-KEY': 'my-key',
        'X-BAPI-TIMESTAMP': at,
        'X-BAPI-RECV-WINDOW': '5000',
        'X-BAPI-SIGN': createHmac('sha256', key.secret)
          .update(`${at}my-key5000${text}`)
          .digest('hex'),
      })
    }
  })

  it('at market waits for what kind of account it is, once', async () => {
    const { net, account } = start(bybit)
    net.answer('POST', said({ orderId: '77' }))
    await account.placeOrder(spot)
    expect(net.sent.filter(isAboutKey)).toHaveLength(0)
    await account.placeOrder(spotMarket)
    await account.placeOrder(spotMarket)
    expect(net.sent.filter(isAboutKey)).toHaveLength(1)
  })

  it('goes nowhere from an account that would read it as another', async () => {
    const { net, account } = start(bybit, { uta: 0 })
    expect(await account.check()).toContain('classic ByBit account')
    expect(await account.placeOrder(spotMarket)).toMatchObject({
      state: 'refused',
      error: { message: expect.stringContaining('upgrades it for free') },
    })
    expect(net.sent.filter((each) => !isAboutKey(each))).toEqual([])
  })

  it('goes nowhere when ByBit would not do what it says', async () => {
    const { net, account } = start(bybit)
    const orders: Array<[object, string]> = [
      [{ ...spot, size: { money: '100' } }, 'no size in money'],
      [{ ...spotMarket, exits: { stop: '45000' } }, 'no stop or target along'],
      [{ ...spot, reduceOnly: true }, 'spot has none'],
      [{ ...spot, size: { coins: '0.0000001' } }, 'steps of 0.000001'],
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

  it('says why ByBit said no', async () => {
    const cases: Array<[number, string, object]> = [
      [170131, 'Insufficient balance.', { said: 'Insufficient balance.' }],
      [10005, 'Permission denied', { kind: 'key' }],
      [
        10002,
        'invalid request',
        { said: expect.stringContaining('The clock of this device is off') },
      ],
    ]
    for (const [code, words, error] of cases) {
      const { net, account, exchange } = start(bybit)
      net.answer('POST', no(code, words))
      expect(await account.placeOrder(spot)).toMatchObject({
        state: 'refused',
        error,
      })
      exchange.close()
    }
  })

  it('is looked for when ByBit does not know whether it took it', async () => {
    const { net, account } = start(bybit)
    net
      .answer('POST', no(10016, 'Internal server error.'))
      .answer('/order/realtime', list(raw()))
    expect(await account.placeOrder(spot)).toMatchObject({
      state: 'accepted',
      id: '1523347543495541248',
    })
    expect(partsOf(net.sent[1])).toEqual([
      'GET api.bybit.com/v5/order/realtime',
      { category: 'spot', symbol: 'BTCUSDT', orderLinkId: 'mine-1' },
    ])
  })

  it('has an id that ByBit takes', async () => {
    const { net, account } = start(bybit)
    net.answer('POST', said({ orderId: '77' }))
    const id = `${'long '.repeat(20)}`
    await account.placeOrder({ ...spot, id })
    await account.placeOrder({ ...spot, id })
    const [one, two] = net.sent.map((each) => partsOf(each)[1].orderLinkId)
    expect(one).toMatch(/^[\da-f]{32}$/)
    expect(two).toBe(one)
  })
})

describe('an order on ByBit Futures', () => {
  const plain = {
    category: 'linear',
    symbol: 'BTCUSDT',
    side: 'Buy',
    qty: '0.5',
    orderLinkId: 'mine-1',
  }
  const closing = { ...futureMarket, side: 'sell', reduceOnly: true } as const
  const cases: Array<[string, object, object]> = [
    [
      'a limit',
      future,
      { ...plain, orderType: 'Limit', price: '48000', timeInForce: 'GTC' },
    ],
    [
      'at market, to close',
      closing,
      { ...plain, side: 'Sell', orderType: 'Market', reduceOnly: true },
    ],
    [
      'a stop that closes',
      { ...closing, trigger: stop },
      {
        ...plain,
        side: 'Sell',
        orderType: 'Market',
        reduceOnly: true,
        triggerPrice: '45000',
        triggerDirection: 2,
      },
    ],
    [
      'a target that closes',
      { ...closing, trigger: target },
      {
        ...plain,
        side: 'Sell',
        orderType: 'Market',
        reduceOnly: true,
        triggerPrice: '52000',
        triggerDirection: 1,
      },
    ],
    [
      'a stop that buys back',
      { ...closing, side: 'buy', trigger: { ...stop, price: '52000' } },
      {
        ...plain,
        orderType: 'Market',
        reduceOnly: true,
        triggerPrice: '52000',
        triggerDirection: 1,
      },
    ],
    [
      'at market with a stop and a target along, for what it fills',
      { ...futureMarket, exits: { stop: '45000', target: '52000' } },
      {
        ...plain,
        orderType: 'Market',
        takeProfit: '52000',
        tpOrderType: 'Market',
        stopLoss: '45000',
        slOrderType: 'Market',
        tpslMode: 'Partial',
      },
    ],
  ]
  for (const [name, order, wanted] of cases) {
    it(`is sent as it was asked for: ${name}`, async () => {
      const { net, account } = start(bybitFutures)
      net.answer('POST', said({ orderId: 'a-b-c' }))
      const answer = await account.placeOrder(order as Order)
      expect(answer).toMatchObject({ state: 'accepted', id: 'a-b-c' })
      expect(net.sent.map(partsOf)).toEqual([
        ['POST api.bybit.com/v5/order/create', wanted as never],
      ])
    })
  }

  it('goes to the test network on paper', async () => {
    const { net, account } = start(bybitFutures, { paper: true, region: 'ES' })
    net.answer('POST', said({ orderId: 'a-b-c' }))
    await account.placeOrder({ ...future, mode: 'paper' })
    expect(partsOf(net.sent[0])[0]).toBe(
      'POST api-testnet.bybit.com/v5/order/create',
    )
  })

  it('says what hedge mode is about', async () => {
    const { net, account } = start(bybitFutures)
    net.answer('POST', no(10001, 'position idx not match position mode'))
    expect(await account.placeOrder(future)).toMatchObject({
      state: 'refused',
      error: { said: expect.stringContaining('only one-way mode works here') },
    })
  })
})

describe('reading an order', () => {
  const read = async (file: typeof bybit, answer: unknown) => {
    const { net, account } = start(file)
    net.answer('/order/realtime', list(answer))
    return account.order(file === bybit ? btc : perp, { id: '1' })
  }

  it('that is filled in part', async () => {
    const order = await read(
      bybit,
      raw({
        orderStatus: 'PartiallyFilled',
        cumExecQty: '0.004000',
        avgPrice: '47999.50',
        cumFeeDetail: { BTC: '0.000004' },
        updatedTime: String(T + 5),
      }),
    )
    expect(order).toEqual({
      id: '1523347543495541248',
      ownId: 'mine-1',
      market: btc,
      side: 'buy',
      type: 'limit',
      price: '48000',
      trigger: null,
      otherTrigger: null,
      paired: false,
      reduceOnly: false,
      wholePosition: false,
      size: '0.0123',
      filled: '0.004',
      averagePrice: '47999.5',
      fee: { amount: '0.000004', currency: 'BTC' },
      state: 'open',
      why: null,
      createdAt: T,
      updatedAt: T + 5,
    })
  })

  it('that was for money has the size of what it bought', async () => {
    const filled = {
      orderType: 'Market',
      price: '0',
      qty: '250',
      orderStatus: 'Filled',
      cumExecQty: '0.005198',
      avgPrice: '48095.4',
    }
    expect(
      await read(bybit, raw({ ...filled, marketUnit: 'quoteCoin' })),
    ).toMatchObject({ size: '0.005198', price: null, state: 'filled' })
    // When it does not say, a purchase was for money.
    expect(await read(bybit, raw(filled))).toMatchObject({ size: '0.005198' })
    expect(
      await read(bybit, raw({ ...filled, qty: '0.0052', side: 'Sell' })),
    ).toMatchObject({ size: '0.0052' })
  })

  it('paid in two currencies has no fee, because it is not one amount', async () => {
    const fees = { BTC: '0.000004', MNT: '0.1' }
    expect(await read(bybit, raw({ cumFeeDetail: fees }))).toMatchObject({
      fee: null,
    })
    expect(
      await read(bybit, raw({ cumFeeDetail: { ...fees, BTC: '0' } })),
    ).toMatchObject({ fee: { amount: '0.1', currency: 'MNT' } })
  })

  const triggers: Array<[string, typeof bybit, object, object]> = [
    ['a stop', bybitFutures, waiting(), { kind: 'stop', price: '45000' }],
    [
      'a target',
      bybitFutures,
      waiting({ triggerPrice: '52000', triggerDirection: 1 }),
      { kind: 'target', price: '52000' },
    ],
    [
      'a target that buys back',
      bybitFutures,
      waiting({ side: 'Buy' }),
      { kind: 'target', price: '45000' },
    ],
    [
      'one of a position, whichever way it goes',
      bybitFutures,
      waiting({
        stopOrderType: 'PartialTakeProfit',
        triggerDirection: 0,
        lastPriceOnCreated: '',
      }),
      { kind: 'target', price: '45000' },
    ],
    [
      'a stop for coins, which does not say which way',
      bybit,
      raw({ side: 'Sell', stopOrderType: 'tpslOrder', triggerPrice: '45000' }),
      { kind: 'stop', price: '45000' },
    ],
    [
      'a target for coins',
      bybit,
      raw({ side: 'Sell', stopOrderType: 'tpslOrder', triggerPrice: '52000' }),
      { kind: 'target', price: '52000' },
    ],
  ]
  it.each(triggers)('that waits: %s', async (_name, file, answer, trigger) => {
    expect(await read(file, answer)).toMatchObject({ trigger, state: 'open' })
  })

  it('knows which ones are for the whole position', async () => {
    const isWhole = async (stopOrderType: string) =>
      (await read(bybitFutures, waiting({ stopOrderType })))?.wholePosition
    expect(await isWhole('StopLoss')).toBe(true)
    expect(await isWhole('TakeProfit')).toBe(true)
    expect(await isWhole('TrailingStop')).toBe(true)
    expect(await isWhole('PartialStopLoss')).toBe(false)
    expect(await isWhole('Stop')).toBe(false)
  })

  it('that is over is on the other list, and may be under another word', async () => {
    const { net, account } = start(bybitFutures)
    net
      .answer('orderStatus=', list(raw({ orderStatus: 'Cancelled' })))
      .answer('/order/', list())
    expect(await account.order(perp, { ownId: 'mine-1' })).toMatchObject({
      state: 'cancelled',
      why: null,
    })
    expect(net.sent.map(({ url }) => new URL(url).pathname)).toEqual([
      '/v5/order/realtime',
      '/v5/order/history',
      '/v5/order/history',
    ])
    net.answer('orderStatus=', list())
    expect(await account.order(perp, { id: 'nobody' })).toBeNull()
  })

  it('says why it is no more', async () => {
    const why = async (more: object) => {
      const order = await read(bybitFutures, raw(more))
      return [order?.state, order?.why]
    }
    expect(
      await why({
        orderStatus: 'Rejected',
        rejectReason: 'EC_PostOnlyWillTakeLiquidity',
      }),
    ).toEqual(['refused', 'EC_PostOnlyWillTakeLiquidity'])
    expect(
      await why({ orderStatus: 'Cancelled', cancelType: 'CancelByReduceOnly' }),
    ).toEqual(['cancelled', 'CancelByReduceOnly'])
    expect(
      await why({ orderStatus: 'Cancelled', cancelType: 'CancelByUser' }),
    ).toEqual(['cancelled', null])
    // A market order for money is done when the rest is too little to buy with.
    expect(await why({ orderStatus: 'PartiallyFilledCanceled' })).toEqual([
      'cancelled',
      null,
    ])
  })
})

describe('cancelling', () => {
  it('goes to each place where an order for coins may be', async () => {
    const { net, account } = start(bybit)
    net.answer(
      'POST',
      no(170213, 'Order does not exist.'),
      said({ orderId: '77' }),
    )
    expect(await account.cancelOrder(btc, '77')).toEqual({ state: 'cancelled' })
    const about = { category: 'spot', symbol: 'BTCUSDT', orderId: '77' }
    expect(net.sent.map(partsOf)).toEqual(
      ['Order', 'tpslOrder'].map((orderFilter) => [
        'POST api.bybit.com/v5/order/cancel',
        { ...about, orderFilter },
      ]),
    )
  })

  it('has one place for futures, and says no to one that is over', async () => {
    const { net, account } = start(bybitFutures)
    net
      .answer('POST', no(110001, 'order not exists or too late to cancel'))
      .answer('/order/realtime', list(raw({ orderStatus: 'Filled' })))
    expect(await account.cancelOrder(perp, '77')).toMatchObject({
      state: 'refused',
      error: { kind: 'gone' },
    })
    expect(partsOf(net.sent[0])[1]).toEqual({
      category: 'linear',
      symbol: 'BTCUSDT',
      orderId: '77',
    })
  })
})

describe('its lists', () => {
  it('are read to the end, for each dollar', async () => {
    const { net, account } = start(bybitFutures)
    const page = (from: number, many: number, nextPageCursor: string) =>
      said({
        list: Array.from({ length: many }, (_all, index) =>
          raw({ orderId: `${from + index}`, updatedTime: String(T + from) }),
        ),
        nextPageCursor,
      })
    net
      .answer('cursor=page%3D2', page(50, 3, 'page%3D3'))
      .answer('settleCoin=USDT', page(0, 50, 'page%3D2'))
      .answer('settleCoin=USDC', page(100, 1, 'page%3Dmore'))
    expect(await account.openOrders()).toHaveLength(54)
    expect(net.sent).toHaveLength(3)
    // The signature is of the address as it was sent.
    const { url, headers } = net.sent.find((each) =>
      each.url.includes('cursor'),
    )!
    expect(headers['X-BAPI-SIGN']).toBe(
      createHmac('sha256', key.secret)
        .update(`${headers['X-BAPI-TIMESTAMP']}my-key5000${url.split('?')[1]}`)
        .digest('hex'),
    )
  })

  it('of the past have the cancelled ones too', async () => {
    const { net, account } = start(bybit)
    net
      .answer(
        'orderStatus=',
        list(raw({ orderId: '2', orderStatus: 'Cancelled' })),
      )
      .answer('/order/history', list(raw({ orderStatus: 'Filled' })))
    const all = await account.pastOrders()
    expect(all.map(({ state }) => state).sort()).toEqual([
      'cancelled',
      'filled',
    ])
  })
})

describe('money and positions', () => {
  const coin = (more: object) => ({
    coin: 'USDT',
    equity: '0',
    walletBalance: '0',
    locked: '0',
    bonus: '0',
    totalPositionIM: '0',
    totalOrderIM: '0',
    unrealisedPnl: '0',
    ...more,
  })

  it('has what is there and what is free', async () => {
    const { net, account } = start(bybit)
    net.answer(
      '/wallet-balance',
      list({
        accountType: 'UNIFIED',
        coin: [
          // A profit that is not cashed in cannot be spent.
          coin({
            equity: '1050.5',
            walletBalance: '1000.5',
            locked: '100',
            totalPositionIM: '200',
            totalOrderIM: '50.5',
          }),
          // And a loss is gone already.
          coin({
            coin: 'USDC',
            equity: '80',
            walletBalance: '100',
            bonus: '5',
          }),
          // Isolated positions leave their margin out.
          coin({
            coin: 'BTC',
            equity: '0.5',
            walletBalance: '0.5',
            locked: '1',
          }),
          coin({
            coin: 'ETH',
            equity: '2',
            walletBalance: '2',
            totalPositionIM: '',
            totalOrderIM: '',
          }),
          coin({ coin: 'XRP' }),
        ],
      }),
    )
    expect(await account.balances()).toEqual([
      { currency: 'USDT', total: '1050.5', available: '650' },
      { currency: 'USDC', total: '80', available: '75' },
      { currency: 'BTC', total: '0.5', available: '0' },
      { currency: 'ETH', total: '2', available: '2' },
    ])
    expect(partsOf(net.sent[0])).toEqual([
      'GET api.bybit.com/v5/account/wallet-balance',
      { accountType: 'UNIFIED' },
    ])
  })

  const rawPosition = {
    positionIdx: 0,
    symbol: 'BTCUSDT',
    side: 'Sell',
    size: '0.500',
    avgPrice: '48000',
    positionValue: '24000',
    leverage: '20',
    markPrice: '47900',
    liqPrice: '',
    positionIM: '1210.5',
    positionMM: '130.5',
    unrealisedPnl: '50',
  }
  const mode = (marginMode: string) => said({ marginMode })

  it('has positions in either dollar, worth what they are now', async () => {
    const { net, account } = start(bybitFutures)
    net
      .answer('/account/info', mode('REGULAR_MARGIN'))
      .answer('settleCoin=USDC', list())
      .answer(
        'settleCoin=USDT',
        list(rawPosition, { ...rawPosition, side: '', size: '0' }),
      )
    expect(await account.positions()).toEqual([
      {
        market: perp,
        side: 'short',
        size: 0.5,
        entry: 48000,
        mark: 47900,
        liquidation: null,
        leverage: 20,
        isolated: false,
        profit: 50,
        worth: 23950,
        margin: 1210.5,
        maintenance: 130.5,
      },
    ])
  })

  it('changes the leverage of a market and not the account', async () => {
    const { net, account } = start(bybitFutures)
    net
      .answer('/account/info', mode('ISOLATED_MARGIN'))
      .answer('/position/list', list({ ...rawPosition, side: '', size: '0' }))
      .answer('/set-leverage', said())
    expect(await account.leverage(perp)).toEqual({ times: 20, isolated: true })
    await account.setLeverage(perp, 20)
    await account.setLeverage(perp, 5)
    await expect(
      account.setLeverage(perp, 5, { isolated: false }),
    ).rejects.toThrow('a setting of the whole account')
    const posted = net.sent.filter(({ method }) => method === 'POST')
    expect(posted.map(partsOf)).toEqual([
      [
        'POST api.bybit.com/v5/position/set-leverage',
        {
          category: 'linear',
          symbol: 'BTCUSDT',
          buyLeverage: '5',
          sellLeverage: '5',
        },
      ],
    ])
    // What it already is counts as done.
    net.answer('/set-leverage', no(110043, 'leverage not modified'))
    await account.setLeverage(perp, 6)
  })
})

describe.each([
  ['ByBit', bybit, 'order.spot'],
  ['ByBit Futures', bybitFutures, 'order.linear'],
] as const)('listening to an account on %s', (_name, file, topic) => {
  const listen = async (options = {}) => {
    const all = start(file, options)
    all.net.answer('/v5/', list())
    const orders: Array<AccountOrder> = []
    const states: Array<string> = []
    all.account.watchOrders(
      (order) => orders.push(order),
      ({ is }) => states.push(is),
    )
    await until(() => (all.net.sockets.at(-1)?.sent.length ?? 0) > 0)
    return { ...all, orders, states }
  }
  const signedIn = { success: true, ret_msg: '', op: 'auth', conn_id: 'x' }

  it('signs in, and is live once ByBit has answered', async () => {
    const { net, states } = await listen()
    expect(net.socket.url).toBe('wss://stream.bybit.com/v5/private')
    const { op, args } = JSON.parse(net.socket.sent[0])
    const [apiKey, until1, signature] = args
    expect([op, apiKey]).toEqual(['auth', 'my-key'])
    expect(until1).toBeGreaterThan(Date.now() + 5_000)
    expect(signature).toBe(
      createHmac('sha256', key.secret)
        .update(`GET/realtime${until1}`)
        .digest('hex'),
    )
    net.socket.says(signedIn)
    await until(() => net.socket.sent.length > 1)
    expect(JSON.parse(net.socket.sent[1])).toEqual({
      req_id: topic,
      op: 'subscribe',
      args: [topic],
    })
    expect(states.at(-1)).toBe('starting')
    net.socket.says({
      success: true,
      ret_msg: '',
      op: 'subscribe',
      req_id: topic,
      conn_id: 'x',
    })
    expect(states.at(-1)).toBe('live')
  })

  it('is told of an order, and that it did not stand after all', async () => {
    const { net, orders } = await listen()
    net.socket.says(
      signedIn,
      { topic, id: '1', creationTime: T, data: [raw()] },
      {
        topic,
        id: '2',
        creationTime: T + 1,
        data: [
          raw({
            orderStatus: 'Rejected',
            rejectReason: 'EC_PostOnlyWillTakeLiquidity',
            updatedTime: String(T + 1),
          }),
        ],
      },
    )
    expect(orders.map(({ state, why }) => [state, why])).toEqual([
      ['open', null],
      ['refused', 'EC_PostOnlyWillTakeLiquidity'],
    ])
  })

  it('stops when the key is not taken', async () => {
    const { net, states } = await listen()
    net.socket.says({
      success: false,
      ret_msg: 'API key is invalid.',
      op: 'auth',
      conn_id: 'x',
    })
    expect(states.at(-1)).toBe('refused')
  })

  it('goes to where the account is', async () => {
    const paper = await listen({ paper: true, region: 'ES' })
    expect(paper.net.socket.url).toBe(
      'wss://stream-testnet.bybit.com/v5/private',
    )
    paper.exchange.close()
    const spain = await listen({ region: 'ES' })
    expect(spain.net.socket.url).toBe(
      file === bybit
        ? 'wss://stream.bybit.eu/v5/private'
        : 'wss://stream.bybit.com/v5/private',
    )
  })
})
