// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Accounts and orders on OKX. Its messages are the examples of its manual with
 * the numbers of each case, and the signatures are made here a second time.
 */
import { createHmac } from 'node:crypto'
import { afterEach, describe, expect, it } from 'bun:test'
import { createExchange } from '../core/exchange'
import { okx } from '../exchanges/okx'
import { FakeNet, keptList, until } from './pretend'
import type { Exchange } from '../core/exchange'
import type { AccountOrder, Balance, Market, Order } from '../types'

const key = { apiKey: 'my-key', secret: 'my-secret', passphrase: 'my-words' }
const T = 1_798_568_159_183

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
  ...btc,
  id: 'BTC-USDT-SWAP',
  kind: 'perp',
  settle: 'USDT',
  size: { step: '0.01', min: '0.01' },
  contractSize: 0.01,
  maxLeverage: 100,
}

/** What a European account trades: filed as a future, settled in dollars. */
const xPerp: Market = {
  ...perp,
  id: 'BTC-USD_UM_XPERP-310404',
  quote: 'USD',
  settle: 'USD',
  size: { step: '1', min: '1' },
  contractSize: 0.0001,
  maxLeverage: 50,
}

let open: Exchange | null = null
afterEach(() => open?.close())

function start({ paper = false, region = 'AR', isWebPage = false } = {}) {
  const net = new FakeNet()
  const exchange = createExchange(okx, {
    network: { ...net.network, isWebPage },
    paper,
    markets: keptList(okx, [btc, perp, xPerp]),
  })
  open = exchange
  const account = exchange.connect({ key, region })
  return { net, exchange, account }
}

const done = (...data: Array<object>) => ({ code: '0', msg: '', data })
const placed = done({ sCode: '0', sMsg: '', ordId: '77', clOrdId: 'mine1' })
const waits = done({ sCode: '0', sMsg: '', algoId: '88', algoClOrdId: 'mine1' })
/** How it says no to one order: the reason is next to it. */
const no = (sCode: string, sMsg: string) => ({
  code: '1',
  msg: 'All operations failed',
  data: [{ sCode, sMsg, ordId: '' }],
})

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

describe('an order on OKX', () => {
  const cases: Array<[string, object, string, object]> = [
    [
      'a limit in spot',
      spot,
      'order',
      {
        instId: 'BTC-USDT',
        tdMode: 'cash',
        side: 'buy',
        sz: '0.0123',
        ordType: 'limit',
        clOrdId: 'mine1',
        px: '48000',
      },
    ],
    [
      'post only',
      { ...spot, postOnly: true },
      'order',
      { ordType: 'post_only' },
    ],
    [
      'a purchase at market, in coins',
      spotMarket,
      'order',
      { ordType: 'market', sz: '0.0123', tgtCcy: 'base_ccy', px: undefined },
    ],
    [
      'a purchase at market, for money',
      { ...spotMarket, size: { money: '250' } },
      'order',
      { ordType: 'market', sz: '250', tgtCcy: 'quote_ccy' },
    ],
    [
      'a sale at market, in coins',
      { ...spotMarket, side: 'sell' },
      'order',
      { side: 'sell', sz: '0.0123', tgtCcy: 'base_ccy' },
    ],
    [
      'a sale at market, for money',
      { ...spotMarket, side: 'sell', size: { money: '250' } },
      'order',
      { side: 'sell', sz: '250', tgtCcy: 'quote_ccy' },
    ],
    [
      'a stop for coins',
      { ...spotMarket, side: 'sell', trigger: stop },
      'order-algo',
      {
        instId: 'BTC-USDT',
        tdMode: 'cash',
        side: 'sell',
        sz: '0.0123',
        ordType: 'conditional',
        algoClOrdId: 'mine1',
        slTriggerPx: '45000',
        slOrdPx: '-1',
      },
    ],
    [
      'a purchase that waits, in coins',
      { ...spotMarket, trigger: stop },
      'order-algo',
      { side: 'buy', sz: '0.0123', tgtCcy: 'base_ccy' },
    ],
    [
      'a stop with a price of its own',
      { ...spot, side: 'sell', price: '44900', trigger: stop },
      'order-algo',
      { slTriggerPx: '45000', slOrdPx: '44900', tgtCcy: undefined },
    ],
    [
      'a stop and a target as one order',
      {
        ...spotMarket,
        side: 'sell',
        trigger: stop,
        otherTrigger: { kind: 'target', price: '52000' },
      },
      'order-algo',
      {
        ordType: 'oco',
        sz: '0.0123',
        slTriggerPx: '45000',
        slOrdPx: '-1',
        tpTriggerPx: '52000',
        tpOrdPx: '-1',
        tgtCcy: undefined,
      },
    ],
    [
      'a future, in contracts',
      future,
      'order',
      {
        instId: 'BTC-USDT-SWAP',
        tdMode: 'cross',
        side: 'buy',
        sz: '50',
        ordType: 'limit',
        clOrdId: 'mine1',
        px: '48000',
      },
    ],
    [
      'a future settled in dollars',
      { ...future, market: xPerp },
      'order',
      {
        instId: 'BTC-USD_UM_XPERP-310404',
        tdMode: 'cross',
        side: 'buy',
        sz: '5000',
        ordType: 'limit',
        clOrdId: 'mine1',
        px: '48000',
      },
    ],
    [
      'a target that closes',
      {
        ...futureMarket,
        side: 'sell',
        reduceOnly: true,
        trigger: { kind: 'target', price: '52000' },
      },
      'order-algo',
      {
        instId: 'BTC-USDT-SWAP',
        tdMode: 'cross',
        side: 'sell',
        sz: '50',
        reduceOnly: true,
        ordType: 'conditional',
        algoClOrdId: 'mine1',
        tpTriggerPx: '52000',
        tpOrdPx: '-1',
      },
    ],
    [
      'a future with both exits',
      { ...futureMarket, exits: { stop: '45000', target: '52000' } },
      'order',
      {
        ordType: 'market',
        sz: '50',
        tgtCcy: undefined,
        attachAlgoOrds: [
          {
            tpTriggerPx: '52000',
            tpOrdPx: '-1',
            slTriggerPx: '45000',
            slOrdPx: '-1',
          },
        ],
      },
    ],
  ]
  for (const [name, order, address, wanted] of cases) {
    it(`is sent as it was asked for: ${name}`, async () => {
      const { net, account } = start()
      net.answer('/trade/order-algo', waits).answer('/trade/order', placed)
      const answer = await account.placeOrder(order as Order)
      expect(answer).toMatchObject({
        state: 'accepted',
        id: address === 'order' ? '77' : '88',
      })
      const [sent] = net.sent
      expect(sent.url).toBe(`https://www.okx.com/api/v5/trade/${address}`)
      const body = JSON.parse(sent.body)
      if ('tdMode' in wanted) expect(body).toEqual(wanted)
      else expect({ ...wanted, ...body }).toEqual({ ...body, ...wanted })
      expect(net.sent).toHaveLength(1)
    })
  }

  it('carries no mark of anybody else', async () => {
    const { net, account } = start()
    net.answer('/trade/order', placed)
    await account.placeOrder(spot)
    expect(Object.keys(net.sent[0].headers).sort()).toEqual([
      'Content-Type',
      'OK-ACCESS-KEY',
      'OK-ACCESS-PASSPHRASE',
      'OK-ACCESS-SIGN',
      'OK-ACCESS-TIMESTAMP',
    ])
    expect(net.sent[0].body).not.toContain('tag')
  })

  it('gets an id that OKX takes, the same one each time', async () => {
    const { net, account } = start()
    net.answer('/trade/order', placed)
    const id = '4b1d-a stop, long after 32 letters and more'
    await account.placeOrder({ ...spot, id })
    await account.order(btc, { ownId: id }).catch(() => {})
    const { clOrdId } = JSON.parse(net.sent[0].body)
    expect(clOrdId).toMatch(/^[0-9a-f]{32}$/)
    expect(net.sent[1].url).toContain(`clOrdId=${clOrdId}`)
  })

  it('goes nowhere when OKX would not do what it says', async () => {
    const { net, account } = start()
    const cases: Array<[object, string]> = [
      [{ ...spot, size: { money: '100' } }, 'no size in money'],
      [{ ...futureMarket, size: { money: '100' } }, 'no size in money'],
      [{ ...spotMarket, exits: { stop: '45000' } }, 'no stop or target along'],
      [{ ...spot, reduceOnly: true }, 'spot has none'],
      [{ ...future, size: { coins: '0.00015' } }, 'steps of 0.0001'],
      [{ ...spot, mode: 'paper' }, 'paper'],
      [
        {
          ...spotMarket,
          side: 'sell',
          size: { money: '100' },
          trigger: stop,
        },
        'no size in money',
      ],
    ]
    for (const [order, words] of cases) {
      const answer = await account.placeOrder(order as Order)
      expect(answer.state).toBe('refused')
      if (answer.state !== 'refused') continue
      expect(answer.error.message).toContain(words)
    }
    expect(net.sent).toEqual([])
  })

  it('takes a stop along where OKX does', async () => {
    const { net, account } = start()
    net.answer('/trade/order', placed)
    const exits = { stop: '45000' }
    for (const order of [
      { ...spot, exits },
      { ...spotMarket, size: { money: '100' }, exits },
      { ...spotMarket, side: 'sell', exits: { stop: '52000' } },
    ]) {
      expect((await account.placeOrder(order as Order)).state).toBe('accepted')
    }
  })

  it('says why OKX said no', async () => {
    const { net, account } = start()
    net.answer(
      '/trade/order',
      no('51008', 'Order failed. Insufficient USDT balance in account'),
    )
    expect(await account.placeOrder(spot)).toMatchObject({
      state: 'refused',
      error: {
        kind: 'refused',
        said: 'Order failed. Insufficient USDT balance in account',
      },
    })
  })

  it('says where an account is set up for futures', async () => {
    const { net, account } = start()
    net.answer(
      '/trade/order',
      no('51010', 'Request unsupported under current account mode'),
    )
    expect(await account.placeOrder(future)).toMatchObject({
      state: 'refused',
      error: {
        said: 'Request unsupported under current account mode. The mode is a setting on OKX itself, and futures need "Futures mode"',
      },
    })
  })

  it('says what to tick when the key may not trade such a market', async () => {
    const { net, account } = start()
    net.answer(
      '/trade/order',
      no(
        '50124',
        'This API Key does not have trading permission for the market',
      ),
    )
    const answer = await account.placeOrder(future)
    expect(answer).toMatchObject({
      state: 'refused',
      error: { kind: 'refused' },
    })
    expect(JSON.stringify(answer)).toContain('Expiry')
  })

  it('says which setting is in the way of an account with two sides', async () => {
    const { net, account } = start()
    net.answer('/trade/order', no('51000', 'Parameter posSide error'))
    const answer = await account.placeOrder(future)
    expect(answer).toMatchObject({ state: 'refused' })
    expect(JSON.stringify(answer)).toContain('One-way mode')
  })

  it('is looked for when OKX does not say whether it took it', async () => {
    const { net, account } = start()
    net
      .answer('/trade/order?', done(raw({ clOrdId: 'mine1' })))
      .answer('/trade/order', { code: '50004', msg: 'API endpoint timeout' })
    expect(await account.placeOrder(spot)).toMatchObject({
      state: 'accepted',
      id: '77',
    })
    expect(net.asked.at(-1)).toContain('instId=BTC-USDT&clOrdId=mine1')
  })
})

describe('a signed request', () => {
  const theirs = (text: string) =>
    createHmac('sha256', key.secret).update(text).digest('base64')

  it('is signed the way the manual says', async () => {
    const { net, account } = start()
    net.answer('/trade/order?', done(raw())).answer('/trade/order', placed)
    await account.placeOrder(spot)
    await account.order(btc, { id: '77' })
    const [post, get] = net.sent
    const at = post.headers['OK-ACCESS-TIMESTAMP']
    expect(at).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/)
    expect(post.headers['OK-ACCESS-SIGN']).toBe(
      theirs(`${at}POST/api/v5/trade/order${post.body}`),
    )
    expect(get.headers['OK-ACCESS-SIGN']).toBe(
      theirs(
        `${get.headers['OK-ACCESS-TIMESTAMP']}GET/api/v5/trade/order?instId=BTC-USDT&ordId=77`,
      ),
    )
    expect(get.headers['OK-ACCESS-KEY']).toBe('my-key')
  })

  it('goes to the company the account is at', async () => {
    const homes = {
      ES: ['https://eea.okx.com', 'wss://wseea.okx.com'],
      EEA: ['https://eea.okx.com', 'wss://wseea.okx.com'],
      US: ['https://us.okx.com', 'wss://wsus.okx.com'],
      AR: ['https://www.okx.com', 'wss://ws.okx.com'],
      GLOBAL: ['https://www.okx.com', 'wss://ws.okx.com'],
    }
    for (const [region, [rest, socket]] of Object.entries(homes)) {
      const { net, account, exchange } = start({ region })
      net.answer('/trade/order', placed)
      await account.placeOrder(spot)
      expect(net.asked).toEqual([`${rest}/api/v5/trade/order`])
      account.watchOrders(() => {})
      await until(() => net.sockets.length === 2)
      expect(net.sockets.map(({ url }) => url).sort()).toEqual([
        `${socket}/ws/v5/business`,
        `${socket}/ws/v5/private`,
      ])
      exchange.close()
    }
  })

  it('has the mark of a demo account', async () => {
    const { net, account } = start({ paper: true, region: 'ES' })
    net.answer('/trade/order', placed)
    await account.placeOrder({ ...spot, mode: 'paper' })
    expect(net.sent[0].headers['x-simulated-trading']).toBe('1')
    expect(net.asked).toEqual(['https://eea.okx.com/api/v5/trade/order'])
    account.watchOrders(() => {})
    await until(() => net.sockets.length === 2)
    expect(net.sockets[0].url).toStartWith('wss://wseeapap.okx.com/')
  })

  it('does not leave a web page that could not read the answer', async () => {
    const { net, account } = start({ region: 'ES', isWebPage: true })
    expect(await account.placeOrder(spot)).toMatchObject({
      state: 'refused',
      error: { kind: 'needs-app' },
    })
    expect(net.sent).toEqual([])
    const global = start({ region: 'AR', isWebPage: true })
    global.net.answer('/trade/order', placed)
    expect((await global.account.placeOrder(spot)).state).toBe('accepted')
  })

  it('says when it is the key', async () => {
    const { net, account } = start()
    net.answer('/account/balance', {
      code: '50119',
      msg: "API key doesn't exist",
      data: [],
    })
    await expect(account.balances()).rejects.toMatchObject({
      kind: 'key',
      said: "API key doesn't exist (50119)",
    })
  })
})

/** An order as its manual shows one. */
function raw(more: object = {}) {
  return {
    accFillSz: '0',
    algoClOrdId: '',
    algoId: '',
    attachAlgoOrds: [],
    avgPx: '',
    cancelSource: '',
    cancelSourceReason: '',
    clOrdId: '',
    cTime: String(T),
    fee: '0',
    feeCcy: 'BTC',
    instId: 'BTC-USDT',
    instType: 'SPOT',
    ordId: '77',
    ordType: 'limit',
    posSide: '',
    px: '48000',
    reduceOnly: 'false',
    side: 'buy',
    source: '',
    state: 'live',
    sz: '0.0123',
    tag: '',
    tdMode: 'cash',
    tgtCcy: '',
    uTime: String(T),
    ...more,
  }
}
/** One that waits for its price. */
function rawWaiting(more: object = {}) {
  return {
    actualPx: '0',
    actualSide: '',
    actualSz: '0',
    algoClOrdId: 'mine1',
    algoId: '88',
    cTime: String(T),
    closeFraction: '',
    failCode: '',
    instId: 'BTC-USDT-SWAP',
    instType: 'SWAP',
    ordId: '',
    ordIdList: [],
    ordPx: '',
    ordType: 'conditional',
    posSide: 'net',
    reduceOnly: 'true',
    side: 'sell',
    slOrdPx: '-1',
    slTriggerPx: '45000',
    state: 'live',
    sz: '50',
    tgtCcy: '',
    tpOrdPx: '',
    tpTriggerPx: '',
    uTime: String(T),
    ...more,
  }
}
/** What the stop above became when its price came. */
const became = (more: object = {}) =>
  raw({
    algoId: '88',
    algoClOrdId: 'mine1',
    source: '7',
    ordId: '99',
    instId: 'BTC-USDT-SWAP',
    instType: 'SWAP',
    side: 'sell',
    ordType: 'market',
    px: '',
    sz: '50',
    reduceOnly: 'true',
    feeCcy: 'USDT',
    uTime: String(T + 9),
    cTime: String(T + 9),
    ...more,
  })
const wentOff = { state: 'effective', ordId: '99', ordIdList: ['99'] }

describe('reading an order', () => {
  it('knows what came of it, and what it cost', async () => {
    const { net, account } = start()
    net.answer(
      '/trade/order?',
      done(
        raw({
          clOrdId: 'mine1',
          state: 'filled',
          accFillSz: '0.0123',
          avgPx: '47990.5',
          fee: '-0.0000123',
          uTime: String(T + 5),
        }),
      ),
    )
    expect(await account.order(btc, { id: '77' })).toEqual({
      id: '77',
      ownId: 'mine1',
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
      filled: '0.0123',
      averagePrice: '47990.5',
      // It writes what somebody paid with a minus in front.
      fee: { amount: '0.0000123', currency: 'BTC' },
      state: 'filled',
      why: null,
      createdAt: T,
      updatedAt: T + 5,
    })
  })

  it('counts one for money in coins', async () => {
    const { net, account } = start()
    const forMoney = {
      ordType: 'market',
      px: '',
      sz: '250',
      tgtCcy: 'quote_ccy',
      avgPx: '50000',
    }
    net.answer(
      '/trade/order?',
      done(raw({ ...forMoney, accFillSz: '0.002' })),
      done(raw({ ...forMoney, accFillSz: '0.0049', state: 'filled' })),
    )
    const half = await account.order(btc, { id: '77' })
    expect(half).toMatchObject({
      size: '0.005',
      filled: '0.002',
      state: 'open',
    })
    const all = await account.order(btc, { id: '77' })
    expect(all).toMatchObject({ size: '0.0049', state: 'filled' })
  })

  it('says why OKX ended one, and nothing when somebody did', async () => {
    const { net, account } = start()
    net.answer(
      '/trade/order?',
      done(
        raw({
          state: 'canceled',
          cancelSource: '1',
          cancelSourceReason: 'Order canceled by user',
        }),
      ),
      done(
        raw({
          state: 'canceled',
          cancelSource: '31',
          cancelSourceReason: 'The post-only order would take liquidity',
        }),
      ),
    )
    const mine = await account.order(btc, { id: '77' })
    expect(mine).toMatchObject({ state: 'cancelled', why: null })
    expect(await account.order(btc, { id: '77' })).toMatchObject({
      state: 'cancelled',
      why: 'The post-only order would take liquidity',
    })
  })

  it('finds one that waits, on the other list', async () => {
    const { net, account } = start()
    net
      .answer('/trade/order?', no('51603', 'Order does not exist'))
      .answer('/trade/order-algo?', done(rawWaiting()))
    expect(await account.order(perp, { id: '88' })).toMatchObject({
      id: '88',
      ownId: 'mine1',
      type: 'market',
      trigger: { kind: 'stop', price: '45000' },
      reduceOnly: true,
      // 50 contracts of 0.01 coins.
      size: '0.5',
      state: 'open',
    })
  })

  it('follows one whose price came to what it became', async () => {
    const { net, account } = start()
    net
      .answer('ordId=88', no('51603', 'Order does not exist'))
      .answer('algoId=88', done(rawWaiting(wentOff)))
      .answer(
        'ordId=99',
        done(became({ state: 'filled', accFillSz: '50', avgPx: '44990' })),
      )
    expect(await account.order(perp, { id: '88' })).toMatchObject({
      id: '88',
      ownId: 'mine1',
      trigger: { kind: 'stop', price: '45000' },
      state: 'filled',
      filled: '0.5',
      averagePrice: '44990',
    })
  })

  it('has none where OKX has none', async () => {
    const { net, account } = start()
    net
      .answer('/trade/order?', no('51603', 'Order does not exist'))
      .answer('/trade/order-algo?', done())
    expect(await account.order(btc, { id: '1' })).toBeNull()
  })
})

describe('cancelling', () => {
  it('goes to the list the order is on', async () => {
    const { net, account } = start()
    const gone = no('51400', 'The order has been filled or does not exist')
    net
      .answer('/trade/cancel-order', placed, gone)
      .answer('/trade/cancel-algos', waits)
    expect(await account.cancelOrder(btc, '77')).toEqual({ state: 'cancelled' })
    expect(net.asked).toHaveLength(1)
    expect(JSON.parse(net.sent[0].body)).toEqual({
      instId: 'BTC-USDT',
      ordId: '77',
    })
    expect(await account.cancelOrder(perp, '88')).toEqual({
      state: 'cancelled',
    })
    expect(JSON.parse(net.sent[2].body)).toEqual([
      { instId: 'BTC-USDT-SWAP', algoId: '88' },
    ])
  })

  it('finds a stop limit that waits in the book by now', async () => {
    const { net, account } = start()
    const gone = no('51400', 'The order has been filled or does not exist')
    net
      .answer('"ordId":"88"', gone)
      .answer('"algoId":"88"', gone)
      .answer('ordId=88', no('51603', 'Order does not exist'))
      .answer('algoId=88', done(rawWaiting({ ...wentOff, slOrdPx: '44900' })))
      .answer('ordId=99', done(became({ ordType: 'limit', px: '44900' })))
      .answer('"ordId":"99"', placed)
    expect(await account.cancelOrder(perp, '88')).toEqual({
      state: 'cancelled',
    })
    expect(net.sent.at(-1)?.body).toContain('"ordId":"99"')
  })

  it('says no to one that is over', async () => {
    const { net, account } = start()
    const gone = no('51400', 'The order has been filled or does not exist')
    net
      .answer('/trade/cancel', gone)
      .answer('/trade/order?', done(raw({ state: 'filled' })))
    expect(await account.cancelOrder(btc, '77')).toMatchObject({
      state: 'refused',
      error: { kind: 'gone' },
    })
  })
})

describe('its lists', () => {
  it('have what waits next to what is in the book', async () => {
    const { net, account } = start()
    net
      .answer('/trade/orders-pending', done(raw({ uTime: String(T + 5) })))
      .answer(
        '/trade/orders-algo-pending',
        done(
          rawWaiting({
            ordType: 'oco',
            tpTriggerPx: '52000',
            tpOrdPx: '-1',
          }),
        ),
      )
    const all = await account.openOrders()
    expect(all.map(({ id }) => id)).toEqual(['77', '88'])
    expect(all[1]).toMatchObject({
      trigger: { kind: 'stop', price: '45000' },
      otherTrigger: { kind: 'target', price: '52000' },
    })
  })

  it('tell of one that went off once', async () => {
    const { net, account } = start()
    net
      .answer('orders-history?instType=SPOT', done(raw({ state: 'filled' })))
      .answer('orders-history?instType=MARGIN', done())
      .answer(
        'orders-history?instType=SWAP',
        done(became({ state: 'filled', accFillSz: '50', avgPx: '44990' })),
      )
      .answer('orders-history?instType=FUTURES', done())
      .answer(
        'state=canceled',
        done(rawWaiting({ algoId: '89', state: 'canceled' })),
      )
      .answer(
        'state=order_failed',
        done(
          rawWaiting({
            algoId: '90',
            state: 'order_failed',
            failCode: '51008',
          }),
        ),
      )
    const all = await account.pastOrders()
    expect(all.map(({ id, state }) => `${id} ${state}`).sort()).toEqual([
      '77 filled',
      '88 filled',
      '89 cancelled',
      '90 refused',
    ])
    expect(all.find(({ id }) => id === '90')?.why).toContain('51008')
  })

  it('leave futures out for whoever trades none', async () => {
    const net = new FakeNet().answer('/trade/', done())
    open = createExchange(okx, {
      network: net.network,
      kinds: ['spot'],
      markets: keptList(okx, [btc]),
    })
    await open.connect({ key }).pastOrders()
    expect(net.asked.filter((url) => /SWAP|FUTURES/.test(url))).toEqual([])
  })
})

describe('money and positions', () => {
  it('has what is there and what is free', async () => {
    const { net, account } = start()
    net.answer(
      '/account/balance',
      done({
        details: [
          { ccy: 'USDT', eq: '1000.50', availBal: '900', availEq: '850.5' },
          { ccy: 'BTC', eq: '0.25', availBal: '0.2', availEq: '' },
          { ccy: 'ETH', eq: '0', availBal: '0', availEq: '' },
        ],
      }),
    )
    net.answer('/account/config', done({}))
    expect(await account.balances()).toEqual([
      { currency: 'USDT', total: '1000.5', available: '850.5' },
      { currency: 'BTC', total: '0.25', available: '0.2' },
    ])
  })

  it('says which money counts as dollars for futures', async () => {
    const { net, account } = start({ region: 'ES' })
    const money = (ccy: string) => ({
      ccy,
      eq: '100',
      availBal: '100',
      availEq: '',
    })
    net
      .answer(
        '/account/balance',
        done({ details: [money('USD'), money('USDC')] }),
      )
      .answer('/account/config', done({ settleCcy: 'USDC' }))
    const settles = async () =>
      (await account.balances()).map((row) => [row.currency, row.settles])
    expect(await settles()).toEqual([
      ['USD', undefined],
      ['USDC', 'USD'],
    ])
    net.answer('/account/config', done({ settleCcy: 'USD' }))
    expect(await settles()).toEqual([
      ['USD', undefined],
      ['USDC', undefined],
    ])
  })

  it('counts a position in coins', async () => {
    const { net, account } = start()
    const position = {
      instId: 'BTC-USDT-SWAP',
      instType: 'SWAP',
      pos: '-50',
      posSide: 'net',
      mgnMode: 'cross',
      avgPx: '47930',
      markPx: '48000',
      liqPx: '',
      lever: '5',
      upl: '-35',
      notionalUsd: '24000',
      imr: '4800',
      margin: '',
      mmr: '96',
    }
    net.answer(
      '/account/positions',
      done(
        position,
        { ...position, pos: '0' },
        { ...position, instId: 'X' },
        // Coins bought on borrowed money are a position to OKX, and not to us.
        { ...position, instId: 'BTC-USDT', instType: 'MARGIN' },
        { ...position, instId: xPerp.id, instType: 'FUTURES', pos: '300' },
      ),
    )
    const [first, second, ...rest] = await account.positions()
    expect(rest).toEqual([])
    expect(second).toMatchObject({ market: xPerp, side: 'long', size: 0.03 })
    expect([first]).toEqual([
      {
        market: perp,
        side: 'short',
        size: 0.5,
        entry: 47930,
        mark: 48000,
        liquidation: null,
        leverage: 5,
        isolated: false,
        profit: -35,
        worth: 24000,
        margin: 4800,
        maintenance: 96,
      },
    ])
  })

  it('sets leverage for positions that share the money', async () => {
    const { net, account } = start()
    net
      .answer('/account/leverage-info', done({ lever: '3', mgnMode: 'cross' }))
      .answer('/account/set-leverage', done({ lever: '10' }))
    expect(await account.setLeverage(perp, 10)).toEqual({
      times: 10,
      isolated: false,
    })
    expect(JSON.parse(net.sent.at(-1)!.body)).toEqual({
      instId: 'BTC-USDT-SWAP',
      lever: '10',
      mgnMode: 'cross',
    })
    await expect(
      account.setLeverage(perp, 10, { isolated: true }),
    ).rejects.toThrow('share the money')
  })
})

describe('listening to an account on OKX', () => {
  async function listen() {
    const all = start()
    const { net, account } = all
    net
      .answer('/trade/orders-pending', done())
      .answer('/trade/orders-algo-pending', done())
      .answer('/account/balance', done({ details: [] }))
      .answer('/account/config', done({}))
    const heard: Array<AccountOrder> = []
    const states: Array<string> = []
    const errors: Array<unknown> = []
    account.watchOrders(
      (order) => heard.push(order),
      (state) => {
        states.push(state.is)
        if ('error' in state) errors.push(state.error)
      },
    )
    await until(
      () =>
        net.sockets.length === 2 &&
        net.sockets.every(({ sent }) => sent.length > 0),
    )
    const socket = (name: string) =>
      net.sockets.find(({ url }) => url.endsWith(name))!
    const letIn = async () => {
      for (const each of net.sockets) each.says({ event: 'login', code: '0' })
      await until(() => net.sockets.every(({ sent }) => sent.length > 1))
      for (const [name, channel] of [
        ['private', 'orders'],
        ['business', 'orders-algo'],
      ]) {
        socket(name).says({
          event: 'subscribe',
          arg: { channel, instType: 'ANY' },
          connId: 'a',
        })
      }
    }
    const orders = (...data: Array<object>) =>
      socket('private').says({ arg: { channel: 'orders' }, data })
    const waiting = (...data: Array<object>) =>
      socket('business').says({ arg: { channel: 'orders-algo' }, data })
    return { ...all, heard, states, errors, socket, letIn, orders, waiting }
  }

  it('signs in first, on both of its connections', async () => {
    const { net, states, socket, letIn } = await listen()
    for (const { sent } of net.sockets) {
      expect(sent).toHaveLength(1)
      const { op, args } = JSON.parse(sent[0])
      expect(op).toBe('login')
      expect(args).toEqual([
        {
          apiKey: 'my-key',
          passphrase: 'my-words',
          timestamp: expect.stringMatching(/^\d{10}$/),
          sign: createHmac('sha256', key.secret)
            .update(`${args[0].timestamp}GET/users/self/verify`)
            .digest('base64'),
        },
      ])
    }
    await letIn()
    expect(states).toEqual(['starting', 'live'])
    expect(JSON.parse(socket('private').sent[1])).toEqual({
      op: 'subscribe',
      args: [{ channel: 'orders', instType: 'ANY' }],
    })
    expect(JSON.parse(socket('business').sent[1])).toEqual({
      op: 'subscribe',
      args: [{ channel: 'orders-algo', instType: 'ANY' }],
    })
  })

  it('gives up when it is not let in, and says why', async () => {
    const { net, states, errors, socket } = await listen()
    // What it says to a key it does not know, recorded.
    socket('private').says({
      event: 'error',
      msg: 'Invalid apiKey',
      code: '60005',
      connId: '6516c0ed',
    })
    expect(states.at(-1)).toBe('refused')
    expect(errors[0]).toMatchObject({ said: 'Invalid apiKey (60005)' })
    await until(() => net.sockets.every(({ closed }) => closed))
    expect(net.sockets).toHaveLength(2)
  })

  it('tells the whole life of a stop as one order', async () => {
    const { heard, letIn, orders, waiting } = await listen()
    await letIn()
    waiting(rawWaiting())
    waiting(rawWaiting({ ...wentOff, uTime: String(T + 9) }))
    orders(became())
    orders(became({ state: 'filled', accFillSz: '50', avgPx: '44990' }))
    expect(
      heard.map(({ id, state, filled }) => `${id} ${state} ${filled}`),
    ).toEqual(['88 open 0', '88 filled 0.5'])
    expect(heard[1]).toMatchObject({
      ownId: 'mine1',
      trigger: { kind: 'stop', price: '45000' },
      reduceOnly: true,
      averagePrice: '44990',
    })
  })

  it('does so too when the news come the other way round', async () => {
    const { heard, letIn, orders, waiting } = await listen()
    await letIn()
    waiting(rawWaiting())
    orders(became({ state: 'filled', accFillSz: '50', avgPx: '44990' }))
    waiting(rawWaiting({ ...wentOff, uTime: String(T + 9) }))
    expect(heard.map(({ id, state }) => `${id} ${state}`)).toEqual([
      '88 open',
      '88 filled',
    ])
  })

  it('says when a stop could not be placed once its price came', async () => {
    const { heard, letIn, waiting } = await listen()
    await letIn()
    waiting(rawWaiting())
    waiting(rawWaiting({ state: 'order_failed', failCode: '51008' }))
    expect(heard.at(-1)).toMatchObject({ id: '88', state: 'refused' })
    expect(heard.at(-1)?.why).toContain('51008')
  })

  it('leaves out what waits for something else', async () => {
    const { heard, letIn, waiting } = await listen()
    await letIn()
    waiting(
      rawWaiting({ ordType: 'move_order_stop', slTriggerPx: '', slOrdPx: '' }),
    )
    expect(heard).toEqual([])
  })

  it('asks for the money after something happened', async () => {
    const { net, account, letIn, orders } = await listen()
    const heard: Array<Array<Balance>> = []
    account.watchBalances((all) => heard.push(all))
    await letIn()
    await until(() => heard.length > 0)
    const before = net.asked.filter((url) => url.includes('balance')).length
    orders(raw({ state: 'filled', accFillSz: '0.0123', avgPx: '48000' }))
    await until(() => heard.length > before)
    expect(heard.length).toBeGreaterThan(before)
  })
})
