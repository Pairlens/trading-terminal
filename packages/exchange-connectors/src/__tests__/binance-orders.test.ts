// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Accounts and orders on Binance and Binance Futures. Its messages are the ones
 * of its manual with the numbers of each case, and the signatures are made here
 * a second time.
 */
import { createHmac } from 'node:crypto'
import { afterEach, describe, expect, it } from 'bun:test'
import { createExchange } from '../core/exchange'
import { binance } from '../exchanges/binance'
import { binanceFutures } from '../exchanges/binance-futures'
import { signed } from '../exchanges/binance-shared'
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
  price: { step: '0.01' },
  size: { step: '0.00001', min: '0.00001', max: '9000', minWorth: '5' },
  contractSize: 1,
}
const perp: Market = {
  ...btc,
  kind: 'perp',
  settle: 'USDT',
  price: { step: '0.1' },
  size: { step: '0.001', min: '0.001', max: '1000' },
}

let open: Exchange | null = null
afterEach(() => open?.close())

function start(
  file: typeof binance,
  { paper = false, region = 'AR', isWebPage = false } = {},
) {
  const net = new FakeNet()
  const list = [file === binance ? btc : perp]
  const exchange = createExchange(file, {
    network: { ...net.network, isWebPage },
    paper,
    region,
    markets: keptList(file, list, { paper, region }),
  })
  open = exchange
  return { net, exchange, account: exchange.connect({ key }) }
}

/** What was sent, without what every signed request has. */
const partsOf = ({ method, url }: { method: string; url: string }) => {
  const { host, pathname, searchParams } = new URL(url)
  const {
    recvWindow: _,
    timestamp: __,
    signature: ___,
    ...said
  } = Object.fromEntries(searchParams)
  return [`${method} ${host}${pathname}`, said] as const
}
const no =
  (code: number, msg: string, status = 400) =>
  () =>
    Response.json({ code, msg }, { status })

const spot = {
  id: 'mine1',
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

/** An order in spot as its manual shows one. */
const raw = (more: object = {}) => ({
  symbol: 'BTCUSDT',
  orderId: 77,
  orderListId: -1,
  clientOrderId: 'mine1',
  price: '48000.00000000',
  origQty: '0.01230000',
  executedQty: '0.00000000',
  origQuoteOrderQty: '0.00000000',
  cummulativeQuoteQty: '0.00000000',
  status: 'NEW',
  timeInForce: 'GTC',
  type: 'LIMIT',
  side: 'BUY',
  stopPrice: '0.00000000',
  icebergQty: '0.00000000',
  time: T,
  updateTime: T,
  isWorking: true,
  workingTime: T,
  selfTradePreventionMode: 'EXPIRE_MAKER',
  ...more,
})
/** And one of a future. */
const rawFuture = (more: object = {}) => ({
  orderId: 77,
  symbol: 'BTCUSDT',
  status: 'NEW',
  clientOrderId: 'mine1',
  price: '48000.00',
  avgPrice: '0.00',
  origQty: '0.500',
  executedQty: '0.000',
  cumQuote: '0.00000',
  timeInForce: 'GTC',
  type: 'LIMIT',
  reduceOnly: false,
  closePosition: false,
  side: 'BUY',
  positionSide: 'BOTH',
  stopPrice: '0.00',
  workingType: 'CONTRACT_PRICE',
  priceProtect: false,
  origType: 'LIMIT',
  time: T,
  updateTime: T,
  ...more,
})
/** One of a future that waits for its price. */
const rawWaiting = (more: object = {}) => ({
  algoId: 88,
  clientAlgoId: 'mine1',
  algoType: 'CONDITIONAL',
  orderType: 'STOP_MARKET',
  symbol: 'BTCUSDT',
  side: 'SELL',
  positionSide: 'BOTH',
  timeInForce: 'GTC',
  quantity: '0.500',
  algoStatus: 'NEW',
  actualOrderId: '',
  actualPrice: '0.00',
  triggerPrice: '45000.00',
  price: '0.00',
  workingType: 'CONTRACT_PRICE',
  closePosition: false,
  priceProtect: false,
  reduceOnly: true,
  createTime: T,
  updateTime: T,
  triggerTime: 0,
  goodTillDate: 0,
  ...more,
})

describe('an order on Binance', () => {
  const cases: Array<[string, object, object]> = [
    [
      'a limit',
      spot,
      {
        symbol: 'BTCUSDT',
        side: 'BUY',
        type: 'LIMIT',
        timeInForce: 'GTC',
        quantity: '0.0123',
        price: '48000',
        newClientOrderId: 'mine1',
        newOrderRespType: 'RESULT',
      },
    ],
    [
      'post only',
      { ...spot, postOnly: true },
      {
        symbol: 'BTCUSDT',
        side: 'BUY',
        type: 'LIMIT_MAKER',
        quantity: '0.0123',
        price: '48000',
        newClientOrderId: 'mine1',
        newOrderRespType: 'RESULT',
      },
    ],
    [
      'a purchase at market, in coins',
      spotMarket,
      {
        symbol: 'BTCUSDT',
        side: 'BUY',
        type: 'MARKET',
        quantity: '0.0123',
        newClientOrderId: 'mine1',
        newOrderRespType: 'RESULT',
      },
    ],
    [
      'a sale at market, for money',
      { ...spotMarket, side: 'sell', size: { money: '250' } },
      {
        symbol: 'BTCUSDT',
        side: 'SELL',
        type: 'MARKET',
        quoteOrderQty: '250',
        newClientOrderId: 'mine1',
        newOrderRespType: 'RESULT',
      },
    ],
    [
      'a stop',
      { ...spotMarket, side: 'sell', trigger: stop },
      {
        symbol: 'BTCUSDT',
        side: 'SELL',
        type: 'STOP_LOSS',
        quantity: '0.0123',
        stopPrice: '45000',
        newClientOrderId: 'mine1',
        newOrderRespType: 'RESULT',
      },
    ],
    [
      'a target with a price of its own',
      { ...spot, side: 'sell', price: '51900', trigger: target },
      {
        symbol: 'BTCUSDT',
        side: 'SELL',
        type: 'TAKE_PROFIT_LIMIT',
        timeInForce: 'GTC',
        quantity: '0.0123',
        price: '51900',
        stopPrice: '52000',
        newClientOrderId: 'mine1',
        newOrderRespType: 'RESULT',
      },
    ],
  ]
  for (const [name, order, wanted] of cases) {
    it(`is sent as it was asked for: ${name}`, async () => {
      const { net, account } = start(binance)
      net.answer('POST', raw())
      const answer = await account.placeOrder(order as Order)
      expect(answer).toMatchObject({ state: 'accepted', id: '77' })
      expect(net.sent.map(partsOf)).toEqual([
        ['POST api.binance.com/api/v3/order', wanted as never],
      ])
      expect(net.sent[0].body).toBe('')
    })
  }

  const pair = {
    ...spotMarket,
    side: 'sell',
    trigger: stop,
    otherTrigger: target,
  } as const
  const both = {
    orderListId: 5,
    contingencyType: 'OCO',
    orderReports: [
      raw({ orderId: 78, orderListId: 5, type: 'LIMIT_MAKER' }),
      raw({ orderId: 77, orderListId: 5, type: 'STOP_LOSS' }),
    ],
  }

  it('is a pair when it is a stop and a target for the same coins', async () => {
    const { net, account } = start(binance)
    net.answer('POST', both)
    // Cancelling the stop takes the other one along, so we go by that one.
    expect(await account.placeOrder(pair)).toMatchObject({
      state: 'accepted',
      id: '77',
    })
    expect(net.sent.map(partsOf)).toEqual([
      [
        'POST api.binance.com/api/v3/orderList/oco',
        {
          symbol: 'BTCUSDT',
          side: 'SELL',
          quantity: '0.0123',
          listClientOrderId: 'mine1-p',
          aboveType: 'LIMIT_MAKER',
          abovePrice: '52000',
          aboveClientOrderId: 'mine1-t',
          belowType: 'STOP_LOSS',
          belowStopPrice: '45000',
          belowClientOrderId: 'mine1',
          newOrderRespType: 'RESULT',
        },
      ],
    ])
  })

  it('has the stop above and the target below for whoever buys back', async () => {
    const { net, account } = start(binance)
    net.answer('POST', both)
    await account.placeOrder({
      ...pair,
      side: 'buy',
      trigger: { kind: 'target', price: '45000' },
      otherTrigger: { kind: 'stop', price: '52000' },
    })
    expect(partsOf(net.sent[0])[1]).toMatchObject({
      aboveType: 'STOP_LOSS',
      aboveStopPrice: '52000',
      aboveClientOrderId: 'mine1',
      belowType: 'LIMIT_MAKER',
      belowPrice: '45000',
      belowClientOrderId: 'mine1-t',
    })
  })

  it('tells what it filled at once', async () => {
    const { net, account } = start(binance)
    net.answer(
      'POST',
      raw({
        type: 'MARKET',
        status: 'FILLED',
        executedQty: '0.01230000',
        cummulativeQuoteQty: '590.28315000',
      }),
    )
    expect(await account.placeOrder(spotMarket)).toMatchObject({
      filled: '0.0123',
      averagePrice: '47990.5',
    })
  })

  it('goes nowhere when Binance would not do what it says', async () => {
    const { net, account } = start(binance)
    const orders: Array<[object, string]> = [
      [{ ...spot, size: { money: '100' } }, 'no size in money'],
      [
        { ...spotMarket, size: { money: '100' }, trigger: stop },
        'no size in money',
      ],
      [{ ...spot, exits: { stop: '45000' } }, 'no stop or target along'],
      [{ ...spot, reduceOnly: true }, 'spot has none'],
      [{ ...spot, size: { coins: '0.000001' } }, 'steps of 0.00001'],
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

  it('says why Binance said no', async () => {
    const { net, account } = start(binance)
    const words = 'Account has insufficient balance for requested action.'
    net.answer('POST', no(-2010, words))
    expect(await account.placeOrder(spot)).toMatchObject({
      state: 'refused',
      error: { kind: 'refused', said: words },
    })
  })

  it('is looked for when Binance does not know whether it took it', async () => {
    const { net, account } = start(binance)
    net
      .answer('GET', raw())
      .answer('POST', no(-1007, 'Timeout waiting for response', 408))
    expect(await account.placeOrder(spot)).toMatchObject({
      state: 'accepted',
      id: '77',
    })
    expect(partsOf(net.sent[1])).toEqual([
      'GET api.binance.com/api/v3/order',
      { symbol: 'BTCUSDT', origClientOrderId: 'mine1' },
    ])
  })
})

describe('an order on Binance Futures', () => {
  const plain = {
    symbol: 'BTCUSDT',
    side: 'BUY',
    quantity: '0.5',
    newClientOrderId: 'mine1',
    newOrderRespType: 'RESULT',
  }
  const waits = {
    symbol: 'BTCUSDT',
    side: 'SELL',
    quantity: '0.5',
    algoType: 'CONDITIONAL',
    clientAlgoId: 'mine1',
  }
  const closing = { ...futureMarket, side: 'sell', reduceOnly: true } as const
  const cases: Array<[string, object, string, object]> = [
    [
      'a limit',
      future,
      'order',
      { ...plain, type: 'LIMIT', price: '48000', timeInForce: 'GTC' },
    ],
    [
      'post only',
      { ...future, postOnly: true },
      'order',
      { ...plain, type: 'LIMIT', price: '48000', timeInForce: 'GTX' },
    ],
    [
      'at market, to close',
      closing,
      'order',
      { ...plain, side: 'SELL', type: 'MARKET', reduceOnly: 'true' },
    ],
    [
      'a stop',
      { ...closing, trigger: stop },
      'algoOrder',
      {
        ...waits,
        type: 'STOP_MARKET',
        triggerPrice: '45000',
        reduceOnly: 'true',
      },
    ],
    [
      'a target with a price of its own',
      {
        ...future,
        side: 'sell',
        price: '51900',
        reduceOnly: true,
        trigger: target,
      },
      'algoOrder',
      {
        ...waits,
        type: 'TAKE_PROFIT',
        triggerPrice: '52000',
        price: '51900',
        timeInForce: 'GTC',
        reduceOnly: 'true',
      },
    ],
    [
      'a stop that opens',
      { ...futureMarket, trigger: { kind: 'stop', price: '50000' } },
      'algoOrder',
      { ...waits, side: 'BUY', type: 'STOP_MARKET', triggerPrice: '50000' },
    ],
  ]
  for (const [name, order, address, wanted] of cases) {
    it(`is sent as it was asked for: ${name}`, async () => {
      const { net, account } = start(binanceFutures)
      net.answer('/algoOrder', rawWaiting()).answer('/order', rawFuture())
      expect(await account.placeOrder(order as Order)).toMatchObject({
        state: 'accepted',
        id: address === 'order' ? '77' : '88',
      })
      expect(net.sent.map(partsOf)).toEqual([
        [`POST fapi.binance.com/fapi/v1/${address}`, wanted as never],
      ])
    })
  }

  it('goes nowhere when Binance would not do what it says', async () => {
    const { net, account } = start(binanceFutures)
    const orders: Array<[object, string]> = [
      [{ ...futureMarket, size: { money: '100' } }, 'no size in money'],
      [{ ...future, exits: { stop: '45000' } }, 'no stop or target along'],
      [
        { ...closing, trigger: stop, otherTrigger: target },
        'no stop and target as one',
      ],
    ]
    for (const [order, words] of orders) {
      const answer = await account.placeOrder(order as Order)
      expect(answer.state).toBe('refused')
      if (answer.state !== 'refused') continue
      expect(answer.error.message).toContain(words)
    }
    expect(net.sent).toEqual([])
  })

  it('says how to change an account that holds both ways', async () => {
    const { net, account } = start(binanceFutures)
    net.answer(
      'POST',
      no(-4061, "Order's position side does not match user's setting."),
    )
    const answer = await account.placeOrder(future)
    expect(answer).toMatchObject({ state: 'refused' })
    if (answer.state !== 'refused') return
    expect(answer.error.said).toContain('one-way mode')
  })

  it('was not taken when Binance had no time for it', async () => {
    const { net, account } = start(binanceFutures)
    net.answer('POST', no(-1008, 'Server is currently overloaded', 503))
    expect(await account.placeOrder(future)).toMatchObject({
      state: 'refused',
      error: { kind: 'busy' },
    })
    expect(net.sent).toHaveLength(1)
  })
})

describe('a signed request', () => {
  it('is signed the way the manual says, with the key of its example', () => {
    const { to, headers } = signed(
      {
        to: '/api/v3/order?symbol=LTCBTC&side=BUY&type=LIMIT&timeInForce=GTC&quantity=1&price=0.1',
      },
      {
        apiKey: 'theirs',
        secret:
          'NhqPtmdSJYdKjVHjA7PZj4Mge3R5YNiP1e3UZjInClVN65XAbvqqM6A7H5fATj0j',
      },
      1_499_827_319_559,
    )
    expect(to).toEndWith(
      '&recvWindow=5000&timestamp=1499827319559&signature=c8db56825ae71d6d79447849e617115f4a920fa2acdcab2b053c4b2838bd6b71',
    )
    expect(headers).toEqual({ 'X-MBX-APIKEY': 'theirs' })
  })

  it('carries no mark of anybody else', async () => {
    const { net, account } = start(binance)
    net.answer('POST', raw())
    await account.placeOrder(spot)
    const [{ url, headers }] = net.sent
    expect(headers).toEqual({ 'X-MBX-APIKEY': 'my-key' })
    const [, said, signature] = /\?(.*)&signature=(.*)$/.exec(url)!
    expect(signature).toBe(
      createHmac('sha256', key.secret).update(said).digest('hex'),
    )
  })

  it('has an id that Binance takes, the same one each time', async () => {
    const { net, account } = start(binance)
    net.answer('POST', raw()).answer('GET', raw())
    const id = 'a stop, 4b1d, long after 36 letters and more'
    await account.placeOrder({ ...spot, id })
    await account.order(btc, { ownId: id })
    const { newClientOrderId } = partsOf(net.sent[0])[1]
    expect(newClientOrderId).toMatch(/^[0-9a-f]{32}$/)
    expect(partsOf(net.sent[1])[1].origClientOrderId).toBe(newClientOrderId)
  })

  it('goes to the exchange of its country, and to the test network', async () => {
    const homes = [
      [{ region: 'US' }, 'https://api.binance.us/'],
      [{ region: 'ES' }, 'https://api.binance.com/'],
      [{ region: 'US', paper: true }, 'https://testnet.binance.vision/'],
    ] as const
    for (const [where, home] of homes) {
      const { net, account, exchange } = start(binance, where)
      net.answer('POST', raw())
      const mode = 'paper' in where ? 'paper' : 'live'
      await account.placeOrder({ ...spot, mode })
      expect(net.asked).toHaveLength(1)
      expect(net.asked[0]).toStartWith(home)
      exchange.close()
    }
  })

  it('does not leave a web page, which may not send a key', async () => {
    for (const file of [binance, binanceFutures]) {
      const { net, account, exchange } = start(file, { isWebPage: true })
      const answer = await account.placeOrder(file === binance ? spot : future)
      expect(answer).toMatchObject({
        state: 'refused',
        error: { kind: 'needs-app' },
      })
      expect(net.sent).toEqual([])
      exchange.close()
    }
  })

  it('says when it is the key', async () => {
    const { net, account } = start(binance)
    const words = 'Invalid API-key, IP, or permissions for action.'
    net.answer('GET', no(-2015, words, 401))
    await expect(account.balances()).rejects.toMatchObject({
      kind: 'key',
      said: `${words} (-2015)`,
    })
  })
})

describe('reading an order', () => {
  it('knows what came of one in spot', async () => {
    const { net, account } = start(binance)
    net.answer(
      'GET',
      raw({
        type: 'STOP_LOSS_LIMIT',
        side: 'SELL',
        status: 'PARTIALLY_FILLED',
        stopPrice: '48100.00000000',
        executedQty: '0.00400000',
        cummulativeQuoteQty: '192.00000000',
        updateTime: T + 5,
      }),
    )
    expect(await account.order(btc, { id: '77' })).toEqual({
      id: '77',
      ownId: 'mine1',
      market: btc,
      side: 'sell',
      type: 'limit',
      price: '48000',
      trigger: { kind: 'stop', price: '48100' },
      otherTrigger: null,
      paired: false,
      reduceOnly: false,
      wholePosition: false,
      size: '0.0123',
      filled: '0.004',
      averagePrice: '48000',
      fee: null,
      state: 'open',
      why: null,
      createdAt: T,
      updatedAt: T + 5,
    })
  })

  it('has none where Binance has none', async () => {
    const { net, account } = start(binanceFutures)
    net.answer('GET', no(-2013, 'Order does not exist.'))
    expect(await account.order(perp, { id: '1' })).toBeNull()
    expect(net.sent.map((each) => partsOf(each)[0])).toEqual([
      'GET fapi.binance.com/fapi/v1/order',
      'GET fapi.binance.com/fapi/v1/algoOrder',
    ])
  })

  it('finds a future that waits on the other list', async () => {
    const { net, account } = start(binanceFutures)
    net
      .answer('/order?', no(-2013, 'Order does not exist.'))
      .answer('/algoOrder?', rawWaiting())
    expect(await account.order(perp, { ownId: 'mine1' })).toMatchObject({
      id: '88',
      ownId: 'mine1',
      type: 'market',
      price: null,
      trigger: { kind: 'stop', price: '45000' },
      reduceOnly: true,
      size: '0.5',
      averagePrice: null,
      state: 'open',
    })
  })

  it('follows one whose price came to what it became', async () => {
    const { net, account } = start(binanceFutures)
    net
      .answer('orderId=88', no(-2013, 'Order does not exist.'))
      .answer(
        'algoId=88',
        rawWaiting({ algoStatus: 'TRIGGERED', actualOrderId: '99' }),
      )
      .answer(
        'orderId=99',
        rawFuture({
          orderId: 99,
          clientOrderId: 'theirs',
          type: 'MARKET',
          side: 'SELL',
          status: 'FILLED',
          executedQty: '0.500',
          avgPrice: '44990.10',
          price: '0',
          reduceOnly: true,
        }),
      )
    expect(await account.order(perp, { id: '88' })).toMatchObject({
      id: '88',
      ownId: 'mine1',
      trigger: { kind: 'stop', price: '45000' },
      filled: '0.5',
      averagePrice: '44990.1',
      state: 'filled',
    })
  })
})

describe('cancelling', () => {
  it('goes to the list the order is on', async () => {
    const { net, account } = start(binanceFutures)
    net
      .answer(
        'DELETE https://fapi.binance.com/fapi/v1/order',
        rawFuture({ status: 'CANCELED' }),
        no(-2011, 'Unknown order sent.'),
      )
      .answer('DELETE https://fapi.binance.com/fapi/v1/algoOrder', {
        algoId: 88,
        code: '200',
        msg: 'success',
      })
    expect(await account.cancelOrder(perp, '77')).toEqual({
      state: 'cancelled',
    })
    expect(await account.cancelOrder(perp, '88')).toEqual({
      state: 'cancelled',
    })
    expect(net.sent.map(partsOf)).toEqual([
      [
        'DELETE fapi.binance.com/fapi/v1/order',
        { symbol: 'BTCUSDT', orderId: '77' },
      ],
      [
        'DELETE fapi.binance.com/fapi/v1/order',
        { symbol: 'BTCUSDT', orderId: '88' },
      ],
      [
        'DELETE fapi.binance.com/fapi/v1/algoOrder',
        { symbol: 'BTCUSDT', algoId: '88' },
      ],
    ])
  })

  it('says no to one that is over', async () => {
    const { net, account } = start(binance)
    net
      .answer('DELETE', no(-2011, 'Unknown order sent.'))
      .answer('GET', raw({ status: 'FILLED', executedQty: '0.0123' }))
    expect(await account.cancelOrder(btc, '77')).toMatchObject({
      state: 'refused',
      error: { kind: 'gone' },
    })
  })
})

describe('its lists', () => {
  it('have both halves of a pair, which end each other', async () => {
    const { net, account } = start(binance)
    net.answer('/openOrders', [
      raw({
        orderId: 78,
        orderListId: 5,
        type: 'LIMIT_MAKER',
        side: 'SELL',
        price: '52000.00000000',
        clientOrderId: 'mine1-t',
      }),
      raw({
        orderListId: 5,
        type: 'STOP_LOSS',
        side: 'SELL',
        price: '0.00000000',
        stopPrice: '45000.00000000',
        updateTime: T + 1,
      }),
      raw({ orderId: 79, clientOrderId: '' }),
    ])
    const all = await account.openOrders()
    expect(
      all.map(({ id, type, price, trigger, paired }) => [
        id,
        type,
        price,
        trigger?.price ?? null,
        paired,
      ]),
    ).toEqual([
      ['77', 'market', null, '45000', true],
      ['78', 'limit', '52000', null, true],
      ['79', 'limit', '48000', null, false],
    ])
  })

  it('of the past are asked for one market at a time', async () => {
    const { net, account } = start(binanceFutures)
    await expect(account.pastOrders()).rejects.toMatchObject({
      kind: 'refused',
    })
    expect(net.sent).toEqual([])
    net
      .answer('/allOrders', [
        rawFuture({ orderId: 76, status: 'CANCELED', updateTime: T + 1 }),
        rawFuture(),
        rawFuture({
          orderId: 99,
          clientOrderId: 'theirs',
          status: 'FILLED',
          type: 'MARKET',
          side: 'SELL',
          executedQty: '0.500',
          avgPrice: '44990.10',
          updateTime: T + 2,
        }),
      ])
      .answer('/allAlgoOrders', [
        rawWaiting({
          algoStatus: 'FINISHED',
          actualOrderId: '99',
          updateTime: T + 3,
        }),
        rawWaiting({ algoId: 89, algoStatus: 'CANCELED' }),
        rawWaiting({ algoId: 90, algoStatus: 'EXPIRED', updateTime: T - 1 }),
        rawWaiting({ algoId: 91 }),
      ])
    const all = await account.pastOrders(perp)
    expect(
      all.map(({ id, state, averagePrice, ownId }) => [
        id,
        state,
        averagePrice,
        ownId,
      ]),
    ).toEqual([
      ['88', 'filled', '44990.1', 'mine1'],
      ['76', 'cancelled', null, 'mine1'],
      ['89', 'cancelled', null, 'mine1'],
      ['90', 'cancelled', null, 'mine1'],
    ])
  })
})

describe('money and positions', () => {
  it('has what is there in spot and what is free', async () => {
    const { net, account } = start(binance)
    net.answer('/account?', {
      canTrade: true,
      balances: [
        { asset: 'USDT', free: '100.10000000', locked: '20.20000000' },
        { asset: 'BTC', free: '0.00000000', locked: '0.50000000' },
        { asset: 'BNB', free: '0.00000000', locked: '0.00000000' },
      ],
    })
    expect(await account.balances()).toEqual([
      { currency: 'USDT', total: '120.3', available: '100.1' },
      { currency: 'BTC', total: '0.5', available: '0' },
    ])
  })

  it('has what futures are worth and what may be used', async () => {
    const { net, account } = start(binanceFutures)
    net.answer('/fapi/v3/account?', {
      totalMarginBalance: '103.12345678',
      assets: [
        {
          asset: 'USDT',
          walletBalance: '23.72469206',
          marginBalance: '-1.50000000',
          availableBalance: '0.00000000',
        },
        {
          asset: 'USDC',
          walletBalance: '100.00000000',
          marginBalance: '103.12345678',
          availableBalance: '26.72469206',
        },
        { asset: 'BNB', marginBalance: '0.00000000', availableBalance: '0' },
      ],
    })
    expect(await account.balances()).toEqual([
      { currency: 'USDT', total: '-1.5', available: '0' },
      { currency: 'USDC', total: '103.12345678', available: '26.72469206' },
    ])
  })

  const rawPosition = {
    symbol: 'BTCUSDT',
    positionSide: 'BOTH',
    positionAmt: '-0.500',
    entryPrice: '48000.0',
    breakEvenPrice: '47990.4',
    markPrice: '47900.00000000',
    unRealizedProfit: '50.00000000',
    liquidationPrice: '0',
    isolatedMargin: '0',
    notional: '-23950.00000000',
    marginAsset: 'USDT',
    isolatedWallet: '0',
    initialMargin: '1197.50000000',
    maintMargin: '95.80000000',
    positionInitialMargin: '1197.50000000',
    openOrderInitialMargin: '0',
    updateTime: T,
  }

  it('has the leverage of a position, which Binance does not say', async () => {
    const { net, account } = start(binanceFutures)
    net.answer('/positionRisk', [
      rawPosition,
      {
        ...rawPosition,
        positionAmt: '0.100',
        notional: '4790.00',
        isolatedMargin: '490.5',
        positionInitialMargin: '479.00',
        liquidationPrice: '43500.1',
      },
      { ...rawPosition, positionAmt: '0.000' },
    ])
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
        margin: 1197.5,
        maintenance: 95.8,
      },
      expect.objectContaining({
        side: 'long',
        leverage: 10,
        isolated: true,
        margin: 490.5,
        liquidation: 43500.1,
      }),
    ])
  })

  it('changes what is another, and nothing else', async () => {
    const { net, account } = start(binanceFutures)
    net
      .answer('/symbolConfig', [
        { symbol: 'BTCUSDT', marginType: 'CROSSED', leverage: 20 },
      ])
      .answer('POST', { code: 200, msg: 'success' })
    expect(await account.leverage(perp)).toEqual({ times: 20, isolated: false })
    await account.setLeverage(perp, 20)
    expect(net.sent.filter(({ method }) => method === 'POST')).toEqual([])
    await account.setLeverage(perp, 5)
    await account.setLeverage(perp, 5, { isolated: true })
    const posted = net.sent.filter(({ method }) => method === 'POST')
    const leverage = [
      'POST fapi.binance.com/fapi/v1/leverage',
      { symbol: 'BTCUSDT', leverage: '5' },
    ]
    expect(posted.map(partsOf) as Array<unknown>).toEqual([
      leverage,
      [
        'POST fapi.binance.com/fapi/v1/marginType',
        { symbol: 'BTCUSDT', marginType: 'ISOLATED' },
      ],
      leverage,
    ])
  })
})

describe('listening to an account in spot', () => {
  const report = (more: object = {}) => ({
    subscriptionId: 0,
    event: {
      e: 'executionReport',
      E: T,
      s: 'BTCUSDT',
      c: 'mine1',
      S: 'BUY',
      o: 'LIMIT',
      f: 'GTC',
      q: '0.01230000',
      p: '48000.00000000',
      P: '0.00000000',
      F: '0.00000000',
      g: -1,
      C: '',
      x: 'NEW',
      X: 'NEW',
      r: 'NONE',
      i: 77,
      l: '0.00000000',
      z: '0.00000000',
      L: '0.00000000',
      n: '0',
      N: null,
      T,
      t: -1,
      w: true,
      m: false,
      O: T,
      Z: '0.00000000',
      Y: '0.00000000',
      Q: '0.00000000',
      ...more,
    },
  })
  const listen = async (options = {}) => {
    const all = start(binance, options)
    all.net.answer('/openOrders', []).answer('/account?', { balances: [] })
    const orders: Array<AccountOrder> = []
    const states: Array<string> = []
    all.account.watchOrders(
      (order) => orders.push(order),
      ({ is }) => states.push(is),
    )
    await until(() => (all.net.sockets.at(-1)?.sent.length ?? 0) > 0)
    return { ...all, orders, states }
  }

  it('signs in, and is live once Binance has answered', async () => {
    const { net, states } = await listen()
    expect(net.socket.url).toBe('wss://ws-api.binance.com/ws-api/v3')
    const [first] = net.socket.sent.map((frame) => JSON.parse(frame))
    const { timestamp, signature } = first.params
    expect(first).toEqual({
      id: 'in',
      method: 'userDataStream.subscribe.signature',
      params: { apiKey: 'my-key', timestamp, signature },
    })
    expect(signature).toBe(
      createHmac('sha256', key.secret)
        .update(`apiKey=my-key&timestamp=${timestamp}`)
        .digest('hex'),
    )
    expect(states.at(-1)).toBe('starting')
    net.socket.says({ id: 'in', status: 200, result: { subscriptionId: 0 } })
    await until(() => net.socket.sent.length > 1)
    net.socket.says({ id: 'joined', status: 200, result: {} })
    expect(states.at(-1)).toBe('live')
  })

  it('is told of an order with what it cost', async () => {
    const { net, orders } = await listen()
    net.socket.says(
      { id: 'in', status: 200, result: { subscriptionId: 0 } },
      report(),
      report({
        x: 'TRADE',
        X: 'PARTIALLY_FILLED',
        l: '0.00230000',
        z: '0.00230000',
        L: '48000.00000000',
        Z: '110.40000000',
        n: '0.00000230',
        N: 'BTC',
        t: 5,
        T: T + 1,
      }),
      report({
        x: 'TRADE',
        X: 'FILLED',
        l: '0.01000000',
        z: '0.01230000',
        L: '47999.00000000',
        Z: '590.39000000',
        n: '0.00001000',
        N: 'BTC',
        t: 6,
        T: T + 2,
      }),
    )
    expect(
      orders.map(({ state, filled, averagePrice, fee }) => [
        state,
        filled,
        averagePrice,
        fee?.amount ?? null,
      ]),
    ).toEqual([
      ['open', '0', null, null],
      ['open', '0.0023', '48000', '0.0000023'],
      ['filled', '0.0123', '47999.186991869918', '0.0000123'],
    ])
    expect(orders[2]).toMatchObject({ id: '77', ownId: 'mine1', why: null })
  })

  it('knows an order that was cancelled by the id it had', async () => {
    const { net, orders } = await listen()
    net.socket.says(
      { id: 'in', status: 200, result: { subscriptionId: 0 } },
      report({ x: 'CANCELED', X: 'CANCELED', c: 'the cancel', C: 'mine1' }),
    )
    expect(orders.at(-1)).toMatchObject({ ownId: 'mine1', state: 'cancelled' })
  })

  it('stops when the key is not taken, and says why', async () => {
    const { net, states } = await listen()
    net.socket.says({
      id: 'in',
      status: 401,
      error: { code: -2015, msg: 'Invalid API-key, IP, or permissions' },
    })
    expect(states.at(-1)).toBe('refused')
  })

  it('goes to where the account is', async () => {
    const us = await listen({ region: 'US' })
    expect(us.net.socket.url).toBe('wss://ws-api.binance.us/ws-api/v3')
    us.exchange.close()
    const paper = await listen({ paper: true })
    expect(paper.net.socket.url).toBe(
      'wss://ws-api.testnet.binance.vision/ws-api/v3',
    )
  })
})

describe('listening to an account of futures', () => {
  const told = (more: object = {}) => ({
    e: 'ORDER_TRADE_UPDATE',
    E: T,
    T,
    o: {
      s: 'BTCUSDT',
      c: 'theirs',
      S: 'SELL',
      o: 'MARKET',
      f: 'GTC',
      q: '0.5',
      p: '0',
      ap: '0',
      sp: '0',
      x: 'NEW',
      X: 'NEW',
      i: 99,
      l: '0',
      z: '0',
      L: '0',
      T,
      t: 0,
      R: true,
      ot: 'MARKET',
      ps: 'BOTH',
      cp: false,
      rp: '0',
      ...more,
    },
  })
  const waiting = (more: object = {}) => ({
    e: 'ALGO_UPDATE',
    E: T,
    T,
    o: {
      caid: 'mine1',
      aid: 88,
      at: 'CONDITIONAL',
      o: 'STOP_MARKET',
      s: 'BTCUSDT',
      S: 'SELL',
      ps: 'BOTH',
      f: 'GTC',
      q: '0.5',
      X: 'NEW',
      ai: '',
      tp: '45000',
      p: '0',
      cp: false,
      R: true,
      ...more,
    },
  })
  const listen = async (key1 = 'secret-place') => {
    const all = start(binanceFutures)
    all.net
      .answer('/listenKey', { listenKey: key1 })
      .answer('/openOrders', [])
      .answer('/openAlgoOrders', [])
      .answer('/fapi/v3/account', { assets: [] })
    const orders: Array<AccountOrder> = []
    const states: Array<string> = []
    all.account.watchOrders(
      (order) => orders.push(order),
      ({ is }) => states.push(is),
    )
    await until(() => (all.net.sockets.at(-1)?.sent.length ?? 0) > 0)
    return { ...all, orders, states }
  }
  const fills = {
    x: 'TRADE',
    X: 'FILLED',
    l: '0.5',
    z: '0.5',
    L: '44990.1',
    ap: '44990.1',
    n: '11.2',
    N: 'USDT',
    t: 7,
    T: T + 1,
  }
  const words = ({ id, ownId, state, trigger, averagePrice }: AccountOrder) => [
    id,
    ownId,
    state,
    trigger?.price ?? null,
    averagePrice,
  ]

  it('asks where to listen, with the key and no signature', async () => {
    const { net, states } = await listen()
    const [{ method, url, headers }] = net.sent
    expect([method, url]).toEqual([
      'POST',
      'https://fapi.binance.com/fapi/v1/listenKey',
    ])
    expect(headers).toEqual({ 'X-MBX-APIKEY': 'my-key' })
    expect(net.socket.url).toBe(
      'wss://fstream.binance.com/private/ws/secret-place',
    )
    const { id } = JSON.parse(net.socket.sent[0])
    net.socket.says({ result: true, id })
    expect(states.at(-1)).toBe('live')
  })

  it('stops when the key is not taken', async () => {
    const { net, account } = start(binanceFutures)
    net.answer('/listenKey', no(-2015, 'Invalid API-key', 401))
    const states: Array<string> = []
    account.watchOrders(
      () => {},
      ({ is }) => states.push(is),
    )
    await until(() => states.at(-1) === 'refused')
    expect(states.at(-1)).toBe('refused')
    expect(net.sockets).toEqual([])
  })

  it('tells of a stop that went off as the order it was', async () => {
    const { net, orders } = await listen()
    // The new order comes first, and does not say where it came from.
    net.socket.says(
      waiting(),
      waiting({ X: 'TRIGGERING' }),
      told(),
      told(fills),
    )
    expect(orders.map(words)).toEqual([['88', 'mine1', 'open', '45000', null]])
    net.socket.says(waiting({ X: 'TRIGGERED', ai: '99' }))
    expect(orders.map(words).slice(1)).toEqual([
      ['88', 'mine1', 'filled', '45000', '44990.1'],
    ])
    expect(orders.at(-1)).toMatchObject({
      reduceOnly: true,
      fee: { amount: '11.2', currency: 'USDT' },
    })
    net.socket.says(
      waiting({ X: 'FINISHED', ai: '99', ap: '44990.1', aq: '0.5' }),
    )
    expect(orders).toHaveLength(2)
  })

  it('does not hold back an order that has nothing to do with it', async () => {
    const { net, orders } = await listen()
    net.socket.says(waiting(), told({ i: 100, S: 'BUY', R: false }))
    expect(orders.map(words)).toEqual([
      ['88', 'mine1', 'open', '45000', null],
      ['100', 'theirs', 'open', null, null],
    ])
  })

  it('says why a stop did not become an order', async () => {
    const { net, orders } = await listen()
    net.socket.says(
      waiting(),
      waiting({ X: 'REJECTED', rm: 'Margin is insufficient.' }),
    )
    expect(orders.at(-1)).toMatchObject({
      state: 'refused',
      why: 'Margin is insufficient.',
    })
  })

  it('asks for a new place when the old one is no more', async () => {
    const { net } = await listen()
    net.answer('/listenKey', { listenKey: 'another' })
    net.socket.says({ e: 'listenKeyExpired', E: T, listenKey: 'secret-place' })
    await until(() => net.sockets.length > 1)
    expect(net.socket.url).toEndWith('/private/ws/another')
  })
})
