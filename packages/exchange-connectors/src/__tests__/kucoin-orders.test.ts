// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Accounts and orders on KuCoin and KuCoin Futures, for its two kinds of
 * account. Its messages are the ones of its manual with the numbers of each
 * case, and the signatures are made here a second time.
 */
import { createHmac } from 'node:crypto'
import { afterEach, describe, expect, it } from 'bun:test'
import { createExchange } from '../core/exchange'
import { kucoin } from '../exchanges/kucoin'
import { kucoinFutures } from '../exchanges/kucoin-futures'
import { FakeNet, keptList, until, wait } from './pretend'
import type { FakeSocket } from './pretend'
import type { Exchange } from '../core/exchange'
import type { ExchangeFile } from '../format'
import type { AccountOrder, Market, Order } from '../types'

const key = { apiKey: 'my-key', secret: 'my-secret', passphrase: 'my-words' }
const ID = '6d1b345e-2821-40e2-ad83-4ecb18a06876'

const btc: Market = {
  id: 'BTC-USDT',
  kind: 'spot',
  base: 'BTC',
  quote: 'USDT',
  open: true,
  price: { step: '0.1' },
  size: { step: '0.00000001', min: '0.00001' },
  contractSize: 1,
}
const perp: Market = {
  id: 'XBTUSDTM',
  kind: 'perp',
  base: 'BTC',
  quote: 'USDT',
  settle: 'USDT',
  open: true,
  price: { step: '0.1' },
  size: { step: '1', min: '1' },
  contractSize: 0.001,
  maxLeverage: 125,
}

let open: Exchange | null = null
afterEach(() => open?.close())

const said = (data: unknown) => ({ code: '200000', data })
const no = (code: string, msg: string) => ({ code, msg })
const mac = (words: string) =>
  createHmac('sha256', key.secret).update(words).digest('base64')

type How = { paper?: boolean; unified?: boolean; region?: string }

function start(
  file: ExchangeFile,
  { paper = false, unified = false, region }: How = {},
) {
  const door = said({
    token: 'door-1',
    instanceServers: [
      { endpoint: 'wss://door.kucoin.test/', pingInterval: 18_000 },
    ],
  })
  const net = new FakeNet()
    .answer(
      '/account/mode',
      said({ selfAccountMode: unified ? 'UNIFIED' : 'CLASSIC' }),
    )
    .answer('/bullet-private', door)
  const exchange = createExchange(file, {
    network: net.network,
    paper,
    region,
    markets: keptList(file, [file === kucoin ? btc : perp], { paper, region }),
  })
  open = exchange
  const requests = () =>
    net.sent
      .filter(({ url }) => !url.endsWith('/account/mode'))
      .map(({ method, url, body }) => [
        `${method} ${url}`,
        body ? JSON.parse(body) : null,
      ])
  const asked = (socket: FakeSocket) =>
    socket.sent
      .map((frame) => JSON.parse(frame))
      .filter(({ id }) => id !== 'ping')
  return { net, exchange, requests, asked, account: exchange.connect({ key }) }
}

const spot = {
  id: ID,
  mode: 'live',
  market: btc,
  side: 'buy',
  type: 'limit',
  price: '50000',
  size: { coins: '0.01' },
} as const
const { price: _, ...spotMarket } = { ...spot, type: 'market' } as const
const future = { ...spot, market: perp } as const
const { price: __, ...futureMarket } = { ...future, type: 'market' } as const
const stop = { kind: 'stop', price: '45000' } as const
const target = { kind: 'target', price: '60000' } as const

const API = 'https://api.kucoin.com'
const FUTURES = 'https://api-futures.kucoin.com'

type Case = [name: string, order: Order, to: string, body: object]

describe('an order for coins', () => {
  const HF = '/api/v1/hf/orders'
  const STOP = '/api/v1/stop-order'
  const about = { clientOid: ID, symbol: 'BTC-USDT', side: 'buy' }
  const cases: Array<Case> = [
    [
      'limit',
      spot,
      HF,
      { ...about, type: 'limit', size: '0.01', price: '50000' },
    ],
    [
      'limit, only as a maker',
      { ...spot, postOnly: true },
      HF,
      {
        ...about,
        type: 'limit',
        size: '0.01',
        price: '50000',
        postOnly: true,
      },
    ],
    [
      'at market, in coins',
      { ...spotMarket, side: 'sell' },
      HF,
      { ...about, side: 'sell', type: 'market', size: '0.01' },
    ],
    [
      'at market, in money',
      { ...spotMarket, size: { money: '600' } },
      HF,
      { ...about, type: 'market', funds: '600' },
    ],
    [
      'a stop loss at market',
      { ...spotMarket, side: 'sell', trigger: stop },
      STOP,
      {
        ...about,
        side: 'sell',
        type: 'market',
        size: '0.01',
        stop: 'loss',
        stopPrice: '45000',
      },
    ],
    [
      'a target with a price',
      { ...spot, side: 'sell', price: '59000', trigger: target },
      STOP,
      {
        ...about,
        side: 'sell',
        type: 'limit',
        size: '0.01',
        price: '59000',
        stop: 'entry',
        stopPrice: '60000',
      },
    ],
    [
      'one that buys when the price breaks out',
      { ...spotMarket, trigger: { kind: 'stop', price: '60000' } },
      STOP,
      {
        ...about,
        type: 'market',
        size: '0.01',
        stop: 'entry',
        stopPrice: '60000',
      },
    ],
  ]
  for (const [name, order, path, body] of cases) {
    it(`${name} leaves as it was asked for`, async () => {
      const { net, account, requests } = start(kucoin)
      net.answer(`POST ${API}${path}`, said({ orderId: 'o-1' }))
      expect(await account.placeOrder(order)).toMatchObject({
        state: 'accepted',
        id: 'o-1',
      })
      expect(requests()).toEqual([[`POST ${API}${path}`, body]])
    })
  }

  it('is signed the way its manual says, and carries no mark', async () => {
    const { net, account } = start(kucoin)
    net.answer(HF, said({ orderId: 'o-1' }))
    await account.placeOrder(spot)
    const { headers, body } = net.sent.at(-1)!
    const at = headers['KC-API-TIMESTAMP']
    expect(headers).toEqual({
      'Content-Type': 'application/json',
      'KC-API-KEY': 'my-key',
      'KC-API-SIGN': mac(`${at}POST${HF}${body}`),
      'KC-API-TIMESTAMP': at,
      'KC-API-PASSPHRASE': mac('my-words'),
      'KC-API-KEY-VERSION': '3',
    })
    await account.cancelOrder(btc, 'o-1').catch(() => {})
    const taken = net.sent.at(-1)!
    const then = taken.headers['KC-API-TIMESTAMP']
    expect(taken.url).toBe(`${API}${HF}/o-1?symbol=BTC-USDT`)
    expect(taken.headers['KC-API-SIGN']).toBe(
      mac(`${then}DELETE${HF}/o-1?symbol=BTC-USDT`),
    )
  })

  it('of somebody in Europe goes to its company there, and prices do not', async () => {
    const { net, account, exchange, requests } = start(kucoin, { region: 'ES' })
    net
      .answer(`POST https://api.kucoin.eu${HF}`, said({ orderId: 'o-1' }))
      .answer('/trade?', said({ list: [] }))
    expect(await account.placeOrder(spot)).toMatchObject({ state: 'accepted' })
    await exchange.trades(btc)
    expect(requests().map(([to]) => to)).toEqual([
      `POST https://api.kucoin.eu${HF}`,
      `GET ${API}/api/ua/v2/market/trade?tradeType=SPOT&symbol=BTC-USDT`,
    ])
    // Nobody has the other kind of account there.
    expect(net.asked.some((url) => url.includes('/account/mode'))).toBe(false)
  })

  it('on paper is looked over, and nothing is placed', async () => {
    const { net, account, requests } = start(kucoin, { paper: true })
    net.answer(`${HF}/test`, said({ orderId: 'x' }))
    expect(await account.placeOrder({ ...spot, mode: 'paper' })).toEqual({
      state: 'checked',
    })
    const later = { ...spotMarket, mode: 'paper', side: 'sell', trigger: stop }
    expect(await account.placeOrder(later as Order)).toMatchObject({
      state: 'refused',
      error: { message: expect.stringContaining('with a trigger') },
    })
    expect(requests().map(([to]) => to)).toEqual([`POST ${API}${HF}/test`])
  })

  it('that got lost is looked for by our id, in both places', async () => {
    const { net, account } = start(kucoin)
    net
      .answer(`POST ${API}${STOP}`, () => {
        throw new TypeError('reset')
      })
      .answer(`${HF}/client-order/${ID}`, no('400100', 'order_not_exist'))
      .answer(`${STOP}/queryOrderByClientOid`, said([stopRow()]))
    const answer = await account.placeOrder({
      ...spotMarket,
      side: 'sell',
      trigger: stop,
    })
    expect(answer).toMatchObject({ state: 'accepted', id: 'vs-1' })
  })
})

const row = (more: object = {}) => ({
  id: 'o-1',
  clientOid: ID,
  symbol: 'BTC-USDT',
  opType: 'DEAL',
  type: 'limit',
  side: 'buy',
  price: '50000',
  size: '0.01',
  funds: '500',
  dealSize: '0.004',
  dealFunds: '199.6',
  remainSize: '0.006',
  remainFunds: '300.4',
  cancelledSize: '0',
  cancelledFunds: '0',
  fee: '0.1996',
  feeCurrency: 'USDT',
  active: true,
  cancelExist: false,
  createdAt: 1_730_190_310_000,
  lastUpdatedAt: 1_730_190_320_000,
  tradeType: 'TRADE',
  ...more,
})
const stopRow = (more: object = {}) => ({
  id: 'vs-1',
  clientOid: ID,
  symbol: 'BTC-USDT',
  status: 'NEW',
  type: 'market',
  side: 'sell',
  price: null,
  size: '0.01000000000000000000',
  funds: null,
  stop: 'loss',
  stopPrice: '45000.00000000000000000000',
  stopTriggerTime: null,
  tradeType: 'TRADE',
  createdAt: 1_730_190_300_000,
  orderTime: 1_730_190_300_000_000_000,
  ...more,
})

describe('a classic account for coins', () => {
  it('lists what is open, pair by pair, and what waits', async () => {
    const { net, account, requests } = start(kucoin)
    net
      .answer('/active/symbols', said({ symbols: ['BTC-USDT'] }))
      .answer('/active?symbol=BTC-USDT', said([row()]))
      .answer(
        '/stop-order?',
        said({ currentPage: 1, totalPage: 1, items: [stopRow()] }),
      )
    const all = await account.openOrders()
    expect(all).toMatchObject([
      {
        id: 'o-1',
        ownId: ID,
        side: 'buy',
        type: 'limit',
        price: '50000',
        size: '0.01',
        filled: '0.004',
        averagePrice: '49900',
        fee: { amount: '0.1996', currency: 'USDT' },
        state: 'open',
      },
      {
        id: 'vs-1',
        side: 'sell',
        type: 'market',
        price: null,
        trigger: { kind: 'stop', price: '45000' },
        size: '0.01',
        state: 'open',
      },
    ])
    expect(requests()).toHaveLength(3)
  })

  it('asks for the next page of what waits', async () => {
    const { net, account } = start(kucoin)
    const page = (currentPage: number, id: string) =>
      said({ currentPage, totalPage: 2, items: [stopRow({ id })] })
    net
      .answer('/active/symbols', said({ symbols: null }))
      .answer('currentPage=1', page(1, 'vs-1'))
      .answer('currentPage=2', page(2, 'vs-2'))
    const all = await account.openOrders()
    expect(all.map(({ id }) => id).sort()).toEqual(['vs-1', 'vs-2'])
  })

  it('knows how an order ended', async () => {
    const over = { active: false, cancelExist: true }
    const cases: Array<[object, Partial<AccountOrder>]> = [
      [
        { active: false, dealSize: '0.01', dealFunds: '499' },
        { state: 'filled', averagePrice: '49900' },
      ],
      [over, { state: 'cancelled', filled: '0.004' }],
      // In money, and the crumb that is left bought nothing.
      [
        { ...over, type: 'market', price: '0', size: '0', funds: '200' },
        { state: 'filled', type: 'market', price: null, size: '0.004' },
      ],
      [
        { ...over, type: 'market', price: '0', size: '0', dealSize: '0' },
        { state: 'cancelled', filled: '0', fee: null },
      ],
    ]
    for (const [raw, expected] of cases) {
      const { net, account, exchange } = start(kucoin)
      net.answer('/hf/orders/o-1', said(row(raw)))
      expect(await account.order(btc, { id: 'o-1' })).toMatchObject(expected)
      exchange.close()
    }
  })

  it('finds what a stop became by our id', async () => {
    const { net, account } = start(kucoin)
    net
      .answer(
        '/stop-order/vs-1',
        said(
          stopRow({ status: 'TRIGGERED', stopTriggerTime: 1_730_190_330_000 }),
        ),
      )
      .answer(
        `/client-order/${ID}`,
        said(
          row({
            id: 'o-9',
            side: 'sell',
            type: 'market',
            price: '0',
            active: false,
            dealSize: '0.01',
            dealFunds: '449',
          }),
        ),
      )
    expect(await account.order(btc, { id: 'vs-1' })).toMatchObject({
      id: 'vs-1',
      trigger: { kind: 'stop', price: '45000' },
      state: 'filled',
      averagePrice: '44900',
    })
  })

  it('cancels each at its own place', async () => {
    const { net, account, requests } = start(kucoin)
    net.answer('DELETE', said({ cancelledOrderIds: ['vs-1'] }))
    await account.cancelOrder(btc, 'o-1')
    await account.cancelOrder(btc, 'vs-1')
    expect(requests().map(([to]) => to)).toEqual([
      `DELETE ${API}/api/v1/hf/orders/o-1?symbol=BTC-USDT`,
      `DELETE ${API}/api/v1/stop-order/vs-1`,
    ])
  })

  it('has only the money that can trade', async () => {
    const { net, account } = start(kucoin)
    const money = (currency: string, type: string, balance: string) => ({
      id: '1',
      currency,
      type,
      balance,
      available: balance,
      holds: '0',
    })
    net.answer(
      '/api/v1/accounts',
      said([
        money('USDT', 'main', '1000'),
        money('USDT', 'trade', '25.5'),
        money('BTC', 'trade', '0.1'),
        money('USDT', 'margin', '7'),
      ]),
    )
    expect(await account.balances()).toEqual([
      { currency: 'USDT', total: '25.5', available: '25.5' },
      { currency: 'BTC', total: '0.1', available: '0.1' },
    ])
  })

  it('hears of an order, and asks what it cost when it is over', async () => {
    const { net, account, asked } = start(kucoin)
    net
      .answer('/active/symbols', said({ symbols: [] }))
      .answer('/stop-order?', said({ currentPage: 1, totalPage: 0, items: [] }))
      .answer(
        '/hf/fills',
        said({
          lastId: 1,
          items: [
            {
              id: 1,
              orderId: 'o-1',
              symbol: 'BTC-USDT',
              tradeId: 11_116_472_408_358_912,
              side: 'buy',
              price: '49900',
              size: '0.01',
              funds: '499',
              fee: '0.499',
              feeCurrency: 'USDT',
              createdAt: 1_730_190_320_000,
            },
          ],
        }),
      )
    const heard: Array<AccountOrder> = []
    const states: Array<string> = []
    account.watchOrders(
      (order) => heard.push(order),
      ({ is }) => states.push(is),
    )
    await until(() => net.sockets.length > 0)
    const { socket } = net
    expect(socket.url).toBe('wss://door.kucoin.test/?token=door-1')
    socket.says({ id: 'hello', type: 'welcome' })
    await until(() => asked(socket).length > 1)
    const topics = ['/spotMarket/tradeOrdersV2', '/spotMarket/advancedOrders']
    expect(asked(socket)).toEqual(
      topics.map((topic) => ({
        id: topic,
        type: 'subscribe',
        topic,
        privateChannel: 'true',
        response: true,
      })),
    )
    expect(states).not.toContain('live')
    socket.says(...topics.map((id) => ({ id, type: 'ack' })))
    expect(states.at(-1)).toBe('live')
    const word = (type: string, more: object) => ({
      topic: topics[0],
      type: 'message',
      subject: 'orderChange',
      channelType: 'private',
      data: {
        clientOid: ID,
        orderId: 'o-1',
        orderTime: 1_730_190_310_000,
        orderType: 'limit',
        originSize: '0.01',
        price: '50000',
        side: 'buy',
        status: 'open',
        symbol: 'BTC-USDT',
        ts: 1_730_190_310_100_000_000,
        type,
        ...more,
      },
    })
    socket.says(
      word('received', {}),
      word('open', { filledSize: '0', size: '0.01' }),
      word('match', {
        filledSize: '0.01',
        matchPrice: '49900',
        matchSize: '0.01',
        tradeId: '11116472408358913',
        ts: 1_730_190_320_000_000_000,
      }),
      word('filled', { filledSize: '0.01', status: 'done' }),
    )
    await until(() => heard.at(-1)?.fee != null, 4_000)
    expect(heard.map(({ state, fee }) => [state, fee])).toEqual([
      ['open', null],
      ['filled', null],
      ['filled', { amount: '0.499', currency: 'USDT' }],
    ])
    expect(heard.at(-1)).toMatchObject({
      averagePrice: '49900',
      price: '50000',
    })
  })

  it('hears of a stop, and follows it past its trigger', async () => {
    const { net, account, asked } = start(kucoin)
    net
      .answer('/active/symbols', said({ symbols: [] }))
      .answer('/stop-order?', said({ currentPage: 1, totalPage: 0, items: [] }))
      .answer('/stop-order/vs-1', said(stopRow()))
      .answer('/hf/fills', said({ items: [] }))
    const heard: Array<AccountOrder> = []
    account.watchOrders((order) => heard.push(order))
    await until(() => net.sockets.length > 0)
    const { socket } = net
    socket.says({ id: 'hello', type: 'welcome' })
    await until(() => asked(socket).length > 1)
    const word = (type: string) => ({
      topic: '/spotMarket/advancedOrders',
      type: 'message',
      subject: 'stopOrder',
      data: {
        orderId: 'vs-1',
        orderPrice: '0',
        orderType: 'stop',
        side: 'sell',
        size: '0.01',
        stop: 'loss',
        stopPrice: '45000',
        symbol: 'BTC-USDT',
        tradeType: 'TRADE',
        type,
        createdAt: 1_730_190_300_000,
        ts: 1_730_190_300_100_000_000,
      },
    })
    socket.says(word('open'))
    // Whether it sells at market is in no message, so it asks.
    await until(() => heard.length > 0)
    expect(heard[0]).toMatchObject({
      id: 'vs-1',
      ownId: ID,
      type: 'market',
      trigger: { kind: 'stop', price: '45000' },
      state: 'open',
    })
    socket.says(word('triggered'), {
      topic: '/spotMarket/tradeOrdersV2',
      type: 'message',
      subject: 'orderChange',
      data: {
        clientOid: ID,
        orderId: 'o-9',
        orderTime: 1_730_190_330_000,
        orderType: 'market',
        originSize: '0.01',
        filledSize: '0.01',
        side: 'sell',
        status: 'done',
        symbol: 'BTC-USDT',
        type: 'filled',
        ts: 1_730_190_330_100_000_000,
      },
    })
    await until(() => heard.at(-1)?.state === 'filled')
    expect(heard.at(-1)).toMatchObject({
      id: 'vs-1',
      trigger: { kind: 'stop', price: '45000' },
    })
  })

  it('says that a key is wrong with the number of the no', async () => {
    const { net, account } = start(kucoin)
    net.answer('/api/v1/accounts', no('400004', 'KC-API-PASSPHRASE error'))
    await expect(account.balances()).rejects.toMatchObject({
      kind: 'key',
      said: 'KC-API-PASSPHRASE error (400004)',
    })
  })
})

describe('an order for futures', () => {
  const PATH = '/api/v1/orders'
  const about = { clientOid: ID, symbol: 'XBTUSDTM', side: 'buy', size: 10 }
  const cross = { ...about, marginMode: 'CROSS' }
  const cases: Array<Case> = [
    ['limit', future, PATH, { ...cross, type: 'limit', price: '50000' }],
    [
      'at market, that closes',
      { ...futureMarket, side: 'sell', reduceOnly: true },
      PATH,
      { ...cross, side: 'sell', type: 'market', reduceOnly: true },
    ],
    [
      'a stop loss',
      { ...futureMarket, side: 'sell', reduceOnly: true, trigger: stop },
      PATH,
      {
        ...cross,
        side: 'sell',
        type: 'market',
        reduceOnly: true,
        stop: 'down',
        stopPrice: '45000',
        stopPriceType: 'TP',
      },
    ],
    [
      'a target of a position that is short, with a price',
      {
        ...future,
        price: '44000',
        reduceOnly: true,
        trigger: { kind: 'target', price: '45000' },
      },
      PATH,
      {
        ...cross,
        type: 'limit',
        price: '44000',
        reduceOnly: true,
        stop: 'down',
        stopPrice: '45000',
        stopPriceType: 'TP',
      },
    ],
  ]
  const shared = (net: FakeNet) =>
    net
      .answer(
        '/getMarginMode',
        said({ symbol: 'XBTUSDTM', marginMode: 'CROSS' }),
      )
      .answer(
        '/getCrossUserLeverage',
        said({ symbol: 'XBTUSDTM', leverage: '3' }),
      )
      .answer(PATH, said({ orderId: '77' }))
  for (const [name, order, path, body] of cases) {
    it(`${name} leaves as it was asked for`, async () => {
      const { net, account, requests } = start(kucoinFutures)
      shared(net)
      expect(await account.placeOrder(order)).toMatchObject({
        state: 'accepted',
        id: '77',
      })
      expect(requests().at(-1)).toEqual([`POST ${FUTURES}${path}`, body])
    })
  }

  it('sets its leverage first where the money is shared', async () => {
    const { net, account, requests } = start(kucoinFutures)
    shared(net).answer('/changeCrossUserLeverage', said(true))
    await account.placeOrder({ ...futureMarket, leverage: 5 })
    expect(requests().slice(-2)).toEqual([
      [
        `POST ${FUTURES}/api/v2/changeCrossUserLeverage`,
        { symbol: 'XBTUSDTM', leverage: '5' },
      ],
      [`POST ${FUTURES}${PATH}`, { ...cross, type: 'market' }],
    ])
  })

  it('carries its leverage where the position has money of its own', async () => {
    const { net, account, requests } = start(kucoinFutures)
    shared(net)
      .answer(
        '/getMarginMode',
        said({ symbol: 'XBTUSDTM', marginMode: 'ISOLATED' }),
      )
      .answer('/api/v2/position?', said([]))
    const isolated = { ...about, type: 'market', marginMode: 'ISOLATED' }
    await account.placeOrder({ ...futureMarket, leverage: 5 })
    expect(requests().at(-1)![1]).toEqual({ ...isolated, leverage: 5 })
    // Nobody said, and there is no position to go by.
    await account.placeOrder(futureMarket)
    expect(requests().at(-1)![1]).toEqual({ ...isolated, leverage: 1 })
    net.answer(
      '/api/v2/position?',
      said([{ symbol: 'XBTUSDTM', isOpen: true, leverage: '6.01' }]),
    )
    await account.placeOrder(futureMarket)
    expect(requests().at(-1)![1]).toEqual({ ...isolated, leverage: 6 })
    // One that closes needs none.
    await account.placeOrder({ ...futureMarket, reduceOnly: true })
    expect(requests().at(-1)![1]).toEqual({ ...isolated, reduceOnly: true })
  })

  it('takes a market out of what is shared when asked', async () => {
    const { net, account, requests } = start(kucoinFutures)
    shared(net).answer('/changeMarginMode', said({ marginMode: 'ISOLATED' }))
    expect(await account.setLeverage(perp, 5, { isolated: true })).toEqual({
      times: 5,
      isolated: true,
    })
    expect(requests().at(-1)).toEqual([
      `POST ${FUTURES}/api/v2/position/changeMarginMode`,
      { symbol: 'XBTUSDTM', marginMode: 'ISOLATED' },
    ])
  })

  it('on paper is looked over, one with a trigger too', async () => {
    const { net, account, requests } = start(kucoinFutures, { paper: true })
    shared(net).answer(`${PATH}/test`, said({ orderId: 'x' }))
    const order = { ...futureMarket, mode: 'paper', trigger: stop } as const
    expect(
      await account.placeOrder({ ...order, side: 'sell', leverage: 5 }),
    ).toEqual({ state: 'checked' })
    expect(requests().at(-1)![0]).toBe(`POST ${FUTURES}${PATH}/test`)
    // Its leverage is a setting of the real account.
    expect(requests().filter(([to]) => String(to).includes('change'))).toEqual(
      [],
    )
  })

  it('says it when the account is in hedge mode', async () => {
    const { net, account } = start(kucoinFutures)
    shared(net).answer(PATH, no('330011', 'positionMode not match'))
    expect(await account.placeOrder(future)).toMatchObject({
      state: 'refused',
      error: { said: expect.stringContaining('hedge mode') },
    })
  })
})

describe('a classic account for futures', () => {
  const raw = (more: object = {}) => ({
    id: '77',
    clientOid: ID,
    symbol: 'XBTUSDTM',
    type: 'limit',
    side: 'buy',
    price: '50000',
    size: 10,
    value: '500',
    dealValue: '199.6',
    dealSize: 4,
    filledSize: 4,
    avgDealPrice: '49900',
    stop: '',
    stopPrice: null,
    stopTriggered: false,
    reduceOnly: false,
    isActive: true,
    cancelExist: false,
    status: 'open',
    createdAt: 1_730_190_310_000,
    updatedAt: 1_730_190_320_000,
    ...more,
  })
  const page = (...items: Array<unknown>) =>
    said({ currentPage: 1, pageSize: 1_000, totalPage: 1, items })

  it('lists what is open and what waits, in coins', async () => {
    const { net, account } = start(kucoinFutures)
    const waits = {
      id: '78',
      type: 'market',
      side: 'sell',
      price: null,
      filledSize: 0,
      avgDealPrice: '0',
      stop: 'down',
      stopPrice: '45000',
      reduceOnly: true,
      createdAt: 1_730_190_300_000,
      updatedAt: 1_730_190_300_000,
    }
    net.answer('/stopOrders', page(raw(waits))).answer('/orders?', page(raw()))
    expect(await account.openOrders()).toMatchObject([
      { id: '77', size: '0.01', filled: '0.004', averagePrice: '49900' },
      {
        id: '78',
        type: 'market',
        size: '0.01',
        averagePrice: null,
        trigger: { kind: 'stop', price: '45000' },
        reduceOnly: true,
      },
    ])
  })

  it('tells what is over, and how it ended', async () => {
    const { net, account } = start(kucoinFutures)
    const over = { isActive: false, status: 'done' }
    net.answer(
      '/recentDoneOrders',
      said([
        raw({ ...over, filledSize: 10, updatedAt: 1_730_190_330_000 }),
        raw({ ...over, id: '79', cancelExist: true }),
      ]),
    )
    const all = await account.pastOrders()
    expect(all.map(({ id, state }) => [id, state])).toEqual([
      ['77', 'filled'],
      ['79', 'cancelled'],
    ])
  })

  it('has its positions and the money of each dollar', async () => {
    const { net, account } = start(kucoinFutures)
    const held = {
      symbol: 'XBTUSDTM',
      isOpen: true,
      crossMode: false,
      currentQty: -20,
      avgEntryPrice: 50_000,
      markPrice: 48_000,
      markValue: -960,
      liquidationPrice: 59_000,
      unrealisedPnl: 40,
      posMargin: 200,
      posMaint: 5,
      marginMode: 'ISOLATED',
      positionSide: 'BOTH',
      leverage: 5,
      realLeverage: 4.8,
    }
    const money = (currency: string, accountEquity: number) =>
      said({ currency, accountEquity, availableBalance: accountEquity - 200 })
    net
      .answer('/positions', said([held, { ...held, isOpen: false }]))
      .answer('currency=USDT', money('USDT', 1_000.5))
      .answer('currency=USDC', money('USDC', 0))
    expect(await account.positions()).toMatchObject([
      {
        market: { id: 'XBTUSDTM' },
        side: 'short',
        size: 0.02,
        entry: 50_000,
        mark: 48_000,
        liquidation: 59_000,
        leverage: 5,
        isolated: true,
        profit: 40,
        worth: 960,
        margin: 200,
      },
    ])
    expect(await account.balances()).toEqual([
      { currency: 'USDT', total: '1000.5', available: '800.5' },
    ])
  })

  it('hears of an order, whichever way its topic is written', async () => {
    const { net, account, asked } = start(kucoinFutures)
    net
      .answer('/orders?', page())
      .answer('/stopOrders', page())
      .answer(
        '/fills',
        said({
          items: [
            {
              symbol: 'XBTUSDTM',
              tradeId: '1828954878212',
              orderId: '77',
              side: 'buy',
              price: '49900',
              size: 10,
              fee: '0.29',
              feeCurrency: 'USDT',
              tradeTime: 1_730_190_320_000_000_000,
            },
          ],
        }),
      )
    const heard: Array<AccountOrder> = []
    account.watchOrders((order) => heard.push(order))
    await until(() => net.sockets.length > 0)
    const { socket } = net
    socket.says({ id: 'hello', type: 'welcome' })
    await until(() => asked(socket).length > 1)
    expect(asked(socket).map(({ topic }) => topic)).toEqual([
      '/contractMarket/tradeOrders',
      '/contractMarket/advancedOrders',
    ])
    const word = (type: string, more: object) => ({
      topic: '/contractMarket/tradeOrders:XBTUSDTM',
      type: 'message',
      subject: 'symbolOrderChange',
      data: {
        symbol: 'XBTUSDTM',
        orderType: 'limit',
        side: 'buy',
        orderId: '77',
        clientOid: ID,
        orderTime: 1_730_190_310_000_000_000,
        size: '10',
        price: '50000',
        type,
        ts: 1_730_190_310_100_000_000,
        ...more,
      },
    })
    socket.says(
      word('open', { filledSize: '0' }),
      word('match', {
        filledSize: '10',
        matchPrice: '49900',
        matchSize: '10',
        tradeId: '1828954878212',
      }),
      word('filled', { filledSize: '10' }),
    )
    await until(() => heard.at(-1)?.fee != null, 4_000)
    expect(heard.at(-1)).toMatchObject({
      size: '0.01',
      filled: '0.01',
      averagePrice: '49900',
      fee: { amount: '0.29', currency: 'USDT' },
      state: 'filled',
    })
  })
})

describe('a unified account', () => {
  const PLACE = `POST ${API}/api/ua/v2/unified/order/place`
  const coins = {
    tradeType: 'SPOT',
    clientOid: ID,
    symbol: 'BTC-USDT',
    side: 'BUY',
    size: '0.01',
    sizeUnit: 'BASECCY',
  }
  const contracts = {
    ...coins,
    tradeType: 'FUTURES',
    symbol: 'XBTUSDTM',
    size: '10',
    sizeUnit: 'UNIT',
    marginMode: 'ISOLATED',
  }
  const cases: Array<[string, ExchangeFile, Order, object]> = [
    [
      'coins with a price',
      kucoin,
      { ...spot, postOnly: true },
      { ...coins, orderType: 'LIMIT', price: '50000', postOnly: true },
    ],
    [
      'coins in money',
      kucoin,
      { ...spotMarket, size: { money: '600' } },
      { ...coins, orderType: 'MARKET', size: '600', sizeUnit: 'QUOTECCY' },
    ],
    [
      'a stop loss on coins',
      kucoin,
      { ...spotMarket, side: 'sell', trigger: stop },
      {
        ...coins,
        side: 'SELL',
        orderType: 'MARKET',
        triggerDirection: 'DOWN',
        triggerPrice: '45000',
        triggerPriceType: 'TP',
      },
    ],
    [
      'futures with a target',
      kucoinFutures,
      { ...futureMarket, side: 'sell', reduceOnly: true, trigger: target },
      {
        ...contracts,
        side: 'SELL',
        orderType: 'MARKET',
        reduceOnly: true,
        triggerDirection: 'UP',
        triggerPrice: '60000',
        triggerPriceType: 'TP',
      },
    ],
  ]
  const settings = (net: FakeNet) =>
    net
      .answer(
        '/position/margin-mode',
        said({
          items: [
            {
              symbol: 'XBTUSDTM',
              marginMode: 'ISOLATED',
              code: '200000',
              msg: 'success',
            },
          ],
        }),
      )
      .answer(
        '/account/leverage',
        said([{ symbol: 'XBTUSDTM', leverage: '3', marginMode: 'ISOLATE' }]),
      )
      .answer('/order/place', said({ orderId: '9' }))
  for (const [name, file, order, body] of cases) {
    it(`sends ${name} as it was asked for`, async () => {
      const { net, account, requests } = start(file, { unified: true })
      settings(net)
      expect(await account.placeOrder(order)).toMatchObject({
        state: 'accepted',
        id: '9',
      })
      expect(requests().at(-1)).toEqual([PLACE, body])
    })
  }

  it('sets leverage for the market, and shared or not before it', async () => {
    const { net, account, requests } = start(kucoinFutures, { unified: true })
    settings(net).answer('/modify-leverage', said({ leverage: '5' }))
    await account.setLeverage(perp, 5, { isolated: false })
    const base = `POST ${API}/api/ua/v2/unified`
    expect(requests().slice(-2)).toEqual([
      [
        `${base}/position/margin-mode`,
        { symbol: 'XBTUSDTM', marginMode: 'CROSS' },
      ],
      [
        `${base}/account/modify-leverage`,
        { symbol: 'XBTUSDTM', leverage: '5' },
      ],
    ])
  })

  it('hears the no that is hidden under a yes', async () => {
    const { net, account, requests } = start(kucoinFutures, { unified: true })
    settings(net).answer(
      `POST ${API}/api/ua/v2/unified/position/margin-mode`,
      said({
        items: [
          { symbol: 'XBTUSDTM', code: '330005', msg: 'There is a position' },
        ],
      }),
    )
    // The first answer that fits counts, so the one that reads comes first.
    const reading = net.answers.get('/position/margin-mode')!
    net.answers.delete('/position/margin-mode')
    net.answer(
      'GET https://api.kucoin.com/api/ua/v2/unified/position/',
      ...reading,
    )
    await expect(
      account.setLeverage(perp, 5, { isolated: false }),
    ).rejects.toMatchObject({ said: 'There is a position' })
    expect(requests().some(([to]) => String(to).includes('modify'))).toBe(false)
  })

  it('on paper says why not, and places nothing', async () => {
    const { account, requests } = start(kucoin, { unified: true, paper: true })
    expect(await account.placeOrder({ ...spot, mode: 'paper' })).toMatchObject({
      state: 'refused',
      error: { message: expect.stringContaining('unified account') },
    })
    expect(requests()).toEqual([])
  })

  const raw = (more: object = {}) => ({
    orderId: '9',
    symbol: 'BTC-USDT',
    orderType: 'MARKET',
    side: 'SELL',
    size: '0.01',
    sizeUnit: 'BASECCY',
    price: '',
    orderTime: 1_768_816_081_243_361_300,
    updatedTime: 1_768_816_081_248_000_000,
    triggerDirection: '',
    triggerPrice: '',
    filledSize: '0.01',
    avgPrice: '44900',
    fee: '0.449',
    feeCurrency: 'USDT',
    triggerOrderId: '',
    cancelReason: '',
    clientOid: '',
    reduceOnly: '',
    status: 3,
    ...more,
  })

  it('finds what an order became by where that came from', async () => {
    const { net, account } = start(kucoin, { unified: true })
    net
      .answer(
        '/order/detail',
        said(
          raw({
            clientOid: ID,
            status: 1,
            triggerDirection: 'DOWN',
            triggerPrice: '45000',
            filledSize: '0',
            avgPrice: '0',
            fee: '0',
          }),
        ),
      )
      .answer(
        '/order/history',
        said({
          items: [
            raw({ orderId: '50', triggerOrderId: '49' }),
            raw({ orderId: '10', triggerOrderId: '9' }),
          ],
        }),
      )
    expect(await account.order(btc, { id: '9' })).toMatchObject({
      id: '9',
      ownId: ID,
      trigger: { kind: 'stop', price: '45000' },
      state: 'filled',
      averagePrice: '44900',
      fee: { amount: '0.449', currency: 'USDT' },
    })
  })

  it('shows its money, and says of futures that it is the same', async () => {
    const money = said({
      accounts: [
        {
          accountType: 'UNIFIED',
          currencies: [
            { currency: 'USDT', equity: '100.50', hold: '1', available: '90' },
          ],
        },
      ],
    })
    const row = { currency: 'USDT', total: '100.5', available: '90' }
    const first = start(kucoin, { unified: true })
    first.net.answer('/account/balance', money)
    expect(await first.account.balances()).toEqual([row])
    first.exchange.close()
    const second = start(kucoinFutures, { unified: true })
    second.net.answer('/account/balance', money)
    expect(await second.account.balances()).toEqual([
      { ...row, isShared: true },
    ])
  })

  it('has its positions', async () => {
    const { net, account } = start(kucoinFutures, { unified: true })
    net.answer(
      '/position/open-list',
      said([
        {
          symbol: 'XBTUSDTM',
          marginMode: 'CROSS',
          size: '-20',
          entryPrice: '50000',
          positionValue: '-960',
          positionMargin: '192',
          markPrice: '48000',
          leverage: '5',
          unrealizedPnL: '40',
          maintenanceMargin: '5',
          liquidationPrice: '',
        },
      ]),
    )
    expect(await account.positions()).toMatchObject([
      { side: 'short', size: 0.02, isolated: false, worth: 960, profit: 40 },
    ])
  })

  it('signs in on its socket and hears of its own half only', async () => {
    const { net, account, asked } = start(kucoin, { unified: true })
    net.answer(
      '/order/open-list',
      said({ pageNumber: 1, totalPage: 0, items: [] }),
    )
    const heard: Array<AccountOrder> = []
    const states: Array<string> = []
    account.watchOrders(
      (order) => heard.push(order),
      ({ is }) => states.push(is),
    )
    await until(() => net.sockets.length > 0)
    const { socket } = net
    expect(socket.url).toBe('wss://wsapi-push.kucoin.com')
    await until(() => asked(socket).length > 0)
    const [who] = asked(socket)
    const at = who['kc-api-timestamp']
    expect(who).toEqual({
      id: 'in',
      op: 'auth',
      'kc-api-key': 'my-key',
      'kc-api-timestamp': at,
      'kc-api-sign': mac(`${at}POST/api/websocket/users/verify`),
      'kc-api-passphrase': mac('my-words'),
    })
    socket.says({ sessionId: 'x', message: 'welcome', pingInterval: 18_000 })
    await wait(10)
    expect(asked(socket)).toHaveLength(1)
    socket.says({ id: '71611efd', result: true })
    await until(() => asked(socket).length > 1)
    expect(asked(socket)[1]).toEqual({
      id: 'orderAll',
      action: 'SUBSCRIBE',
      channel: 'orderAll',
      tradeType: 'UNIFIED',
    })
    socket.says({ id: 'orderAll', result: 'true' })
    expect(states.at(-1)).toBe('live')
    const word = (more: object) => ({
      T: 'orderAll.UNIFIED',
      P: 1_776_153_224_036_666_000,
      d: {
        tT: 'SPOT',
        oi: '9',
        ci: ID,
        os: 0,
        eT: 'OPEN',
        s: 'BTC-USDT',
        S: 'SELL',
        oT: 'MARKET',
        p: '',
        q: '0.01',
        qU: 'BASECCY',
        fS: '0',
        aP: '0',
        f: '0',
        fC: 'USDT',
        cR: '',
        tD: 'DOWN',
        tP: '45000',
        toi: '',
        rO: false,
        O: 1_776_153_224_034_091_000,
        U: 1_776_153_224_036_325_000,
        ...more,
      },
    })
    socket.says(
      word({ tT: 'FUTURES', s: 'XBTUSDTM', oi: '8' }),
      word({}),
      word({ os: 1 }),
      word({
        oi: '10',
        ci: '',
        toi: '9',
        os: '3',
        eT: 'FILL',
        tD: '',
        tP: '',
        fS: '0.01',
        aP: '44900',
        f: '0.449',
      }),
    )
    await until(() => heard.at(-1)?.state === 'filled')
    expect(heard.map(({ id, state }) => `${id} ${state}`)).toContain('9 open')
    expect(heard.at(-1)).toMatchObject({
      id: '9',
      ownId: ID,
      trigger: { kind: 'stop', price: '45000' },
      averagePrice: '44900',
      fee: { amount: '0.449', currency: 'USDT' },
    })
    expect(new Set(heard.map(({ id }) => id))).toEqual(new Set(['9']))
  })

  it('that may not sign in says so', async () => {
    const { net, account } = start(kucoin, { unified: true })
    const states: Array<any> = []
    account.watchOrders(
      () => {},
      (state) => states.push(state),
    )
    await until(() => net.sockets.length > 0)
    await until(() => net.socket.sent.length > 0)
    net.socket.says({ id: 'dfc0', result: false, message: 'auth failed' })
    await until(() => states.at(-1).is === 'refused')
    expect(states.at(-1).error).toMatchObject({ kind: 'key' })
  })
})

describe('a no to an order', () => {
  it('that is over is not a no to the cancel itself', async () => {
    for (const words of [
      'The order cannot be canceled.',
      'order_not_exist',
      'Order is in not cancelable state',
    ]) {
      const { net, account, exchange } = start(kucoin)
      net.answer('DELETE', no('400100', words))
      expect(await account.cancelOrder(btc, 'o-1')).toMatchObject({
        state: 'refused',
        error: { kind: 'gone', said: words },
      })
      exchange.close()
    }
  })

  it('keeps the words of KuCoin', async () => {
    const cases = [
      ['200004', 'Balance insufficient!', 'refused'],
      ['126045', 'This digital asset does not support your region', 'region'],
      ['400007', 'Access denied, require more permission.', 'key'],
    ]
    for (const [code, words, kind] of cases) {
      const { net, account, exchange } = start(kucoin)
      net.answer('POST', no(code, words))
      expect(await account.placeOrder(spot)).toMatchObject({
        state: 'refused',
        error: { kind, said: expect.stringContaining(words) },
      })
      exchange.close()
    }
  })
})
