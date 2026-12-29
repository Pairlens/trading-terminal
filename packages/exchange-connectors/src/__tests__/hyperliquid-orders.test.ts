// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Every kind of order on Hyperliquid, next to what its own program sends for
 * it. Prices of a trigger are 10% off there too, and 5% off the middle of the
 * book at market.
 */
import { afterEach, describe, expect, it, setSystemTime } from 'bun:test'
import { createExchange } from '../core/exchange'
import { hyperliquid } from '../exchanges/hyperliquid'
import answers from './frames/hyperliquid-orders.json'
import { FakeNet, keptList, until } from './pretend'
import type { Exchange } from '../core/exchange'
import type { AccountOrder, Balance, Market, Order } from '../types'

const AGENT = answers.address
const ADDRESS = '0x1111111111111111111111111111111111111111'
const key = { address: ADDRESS, privateKey: answers.key }

const btc: Market = {
  id: 'BTC',
  kind: 'perp',
  base: 'BTC',
  quote: 'USDC',
  settle: 'USDC',
  open: true,
  price: { figures: 5, decimals: 1 },
  size: { step: '0.00001', minWorth: '10' },
  contractSize: 1,
  maxLeverage: 40,
  own: { asset: 3, onlyIsolated: false },
}

let open: Exchange | null = null
afterEach(() => {
  setSystemTime()
  open?.close()
})

function start(paper = false) {
  const net = new FakeNet().answer('l2Book', {
    coin: 'BTC',
    time: 1,
    levels: [[{ px: '47999', sz: '1' }], [{ px: '48001', sz: '1' }]],
  })
  const exchange = createExchange(hyperliquid, {
    network: net.network,
    paper,
    markets: keptList(hyperliquid, [btc], { paper }),
  })
  open = exchange
  return { net, exchange, account: exchange.connect({ key }) }
}
const said = (...statuses: Array<unknown>) => ({
  status: 'ok',
  response: { type: 'order', data: { statuses } },
})

const base = {
  id: '0123456789abcdef0123456789abcdef',
  market: btc,
  side: 'buy',
  size: { coins: '0.0123' },
}
const sell = { ...base, side: 'sell', reduceOnly: true }
const stop = { kind: 'stop', price: '45000' }
const orders: Record<keyof typeof answers.orders, object> = {
  limit: { ...base, type: 'limit', price: '48000' },
  'limit sell, reduce only': { ...sell, type: 'limit', price: '48000' },
  'post only': { ...base, type: 'limit', price: '48000', postOnly: true },
  market: { ...base, type: 'market' },
  stop: { ...sell, type: 'market', trigger: stop },
  target: {
    ...sell,
    type: 'market',
    trigger: { kind: 'target', price: '52000' },
  },
  'stop limit': { ...sell, type: 'limit', price: '44900', trigger: stop },
  'with exits': {
    ...base,
    type: 'limit',
    price: '48000',
    exits: { stop: '45000', target: '52000' },
  },
}

type Signed = { action: object; live: object; paper: object }
/** It writes a number without its leading zeros. The exchange reads both. */
const numbers = ({ r, s, v }: any) => [BigInt(r), BigInt(s), v]

describe('a signed request', () => {
  for (const paper of [false, true]) {
    const mode = paper ? 'paper' : 'live'
    const sameAs = (body: string, theirs: Signed) => {
      const { signature, ...rest } = JSON.parse(body)
      expect(rest).toEqual({ action: theirs.action, nonce: answers.at })
      expect(JSON.stringify(rest.action)).toBe(JSON.stringify(theirs.action))
      expect(numbers(signature)).toEqual(numbers(theirs[mode]))
    }
    for (const [name, order] of Object.entries(orders)) {
      it(`for "${name}" is the same as theirs, ${mode}`, async () => {
        const { net, account } = start(paper)
        net.answer('/exchange', said({ resting: { oid: 7 } }))
        setSystemTime(new Date(answers.at))
        const answer = await account.placeOrder({ ...order, mode } as Order)
        expect(answer).toMatchObject({ state: 'accepted', id: '7' })
        const sent = net.sent.at(-1)!
        expect(sent.url).toBe(
          paper
            ? 'https://api.hyperliquid-testnet.xyz/exchange'
            : 'https://api.hyperliquid.xyz/exchange',
        )
        sameAs(sent.body, answers.orders[name as keyof typeof orders])
      })
    }
    it(`for a cancel and for leverage is the same too, ${mode}`, async () => {
      const { net, account } = start(paper)
      net
        .answer('/exchange', said('success'))
        .answer('activeAssetData', { leverage: { type: 'cross', value: 3 } })
      setSystemTime(new Date(answers.at))
      const { cancel, leverage } = answers.actions
      const [{ o }] = cancel.action.cancels
      expect(await account.cancelOrder(btc, String(o))).toEqual({
        state: 'cancelled',
      })
      sameAs(net.sent.at(-1)!.body, cancel)
      // A moment of its own, so no two requests have the same number.
      setSystemTime(new Date(answers.at - 1))
      const other = start(paper)
      other.net
        .answer('/exchange', said())
        .answer('activeAssetData', { leverage: { type: 'cross', value: 3 } })
      setSystemTime(new Date(answers.at))
      await other.account.setLeverage(btc, 20)
      sameAs(other.net.sent.at(-1)!.body, leverage)
    })
  }

  it('says nothing about who sent it', async () => {
    const { net, account } = start()
    net.answer('/exchange', said({ resting: { oid: 7 } }))
    for (const order of Object.values(orders)) {
      await account.placeOrder({ ...order, mode: 'live' } as Order)
    }
    for (const { url, body } of net.sent) {
      expect(`${url} ${body}`).not.toMatch(/builder|referr|source|ccxt/i)
      expect(body).not.toContain(answers.key.slice(2))
    }
  })
})

describe('its answer to an order', () => {
  const place = async (answer: unknown) => {
    const { net, account } = start()
    net.answer('/exchange', answer)
    return account.placeOrder({ ...orders.limit, mode: 'live' } as Order)
  }

  it('may say that it filled', async () => {
    const filled = { totalSz: '0.0123', avgPx: '47990.50', oid: 9 }
    expect(await place(said({ filled }))).toMatchObject({
      state: 'accepted',
      id: '9',
      filled: '0.0123',
      averagePrice: '47990.5',
    })
  })

  it('may be a no, in two places', async () => {
    expect(await place(said({ error: 'Too small.' }))).toMatchObject({
      state: 'refused',
      error: { kind: 'refused', said: 'Too small.' },
    })
    const response = `User or API Wallet ${AGENT} does not exist.`
    expect(await place({ status: 'err', response })).toMatchObject({
      state: 'refused',
      error: { kind: 'key', said: response },
    })
  })

  it('may be a yes to the order and a no to its stop', async () => {
    const answer = said({ resting: { oid: 7 } }, 'waitingForFill', {
      error: 'Invalid TP/SL price.',
    })
    expect(await place(answer)).toMatchObject({
      state: 'accepted',
      butNot: 'Invalid TP/SL price.',
    })
  })
})

describe('a key', () => {
  it('is an address and the key of an API wallet', () => {
    const { exchange } = start()
    const connect = (more: object) => () =>
      exchange.connect({ key: { ...key, ...more } })
    expect(connect({ address: 'juan' })).toThrow('40 letters')
    expect(connect({ privateKey: '0x12' })).toThrow('64 letters')
    expect(connect({ address: AGENT })).toThrow('belongs to the address itself')
    expect(connect({ privateKey: answers.key.slice(2) })).not.toThrow()
  })

  it('has to belong to the address', async () => {
    const { net, account } = start()
    const data = { user: ADDRESS }
    net.answer('userRole', { role: 'agent', data })
    expect(await account.check()).toBeNull()
    expect(net.sent.at(-1)?.body).toBe(
      JSON.stringify({ type: 'userRole', user: AGENT }),
    )
    net.answer('userRole', { role: 'agent', data: { user: AGENT } })
    expect(await account.check()).toContain('another address')
    net.answer('userRole', { role: 'missing' })
    expect(await account.check()).toContain('does not know')
  })
})

describe('an account', () => {
  const position = {
    coin: 'BTC',
    szi: '-0.5',
    leverage: { type: 'isolated', value: 20 },
    entryPx: '47930.0',
    positionValue: '24000.0',
    unrealizedPnl: '-35.0',
    liquidationPx: '50100.5',
    marginUsed: '1200.0',
  }
  const perp = {
    marginSummary: { accountValue: '1234.50' },
    withdrawable: '34.5',
    assetPositions: [
      { position },
      { position: { ...position, coin: 'not-listed' } },
    ],
  }

  it('has its money with the futures', async () => {
    const { net, account } = start()
    net
      .answer('spotClearinghouseState', {
        balances: [{ coin: 'USDC', total: '77', hold: '0.0' }],
      })
      .answer('clearinghouseState', perp)
    expect(await account.balances()).toEqual([
      { currency: 'USDC', total: '1234.5', available: '34.5' },
    ])
  })

  it('or in one wallet for everything', async () => {
    const { net, account } = start()
    net
      .answer('spotClearinghouseState', {
        balances: [
          { coin: 'USDC', total: '412.188628', hold: '383.226157' },
          { coin: 'HYPE', total: '10.0', hold: '-3.5' },
          { coin: 'PURR', total: '0.0', hold: '0.0' },
          { coin: '+919940', total: '52.0', hold: '0.0' },
        ],
        tokenToAvailableAfterMaintenance: [[0, '28.962471']],
      })
      .answer('clearinghouseState', perp)
    expect(await account.balances()).toEqual([
      { currency: 'USDC', total: '412.188628', available: '28.962471' },
      { currency: 'HYPE', total: '10', available: '10' },
    ])
  })

  it('has positions', async () => {
    const { net, account } = start()
    net.answer('clearinghouseState', perp)
    expect(await account.positions()).toEqual([
      {
        market: btc,
        side: 'short',
        size: 0.5,
        entry: 47930,
        mark: 48000,
        liquidation: 50100.5,
        leverage: 20,
        isolated: true,
        profit: -35,
        worth: 24000,
        margin: 1200,
        maintenance: null,
      },
    ])
  })
})

describe('its messages', () => {
  const T = 1798568159183
  const raw = (more: object = {}) => ({
    coin: 'BTC',
    side: 'B',
    limitPx: '47000.0',
    sz: '0.5',
    oid: 7,
    timestamp: T,
    origSz: '0.5',
    cloid: null,
    ...more,
  })
  const plain = {
    triggerCondition: 'N/A',
    isTrigger: false,
    triggerPx: '0.0',
    children: [],
    isPositionTpsl: false,
    reduceOnly: false,
    orderType: 'Limit',
    tif: 'Gtc',
  }
  const update = (status: string, order: object = {}, at = T) => ({
    channel: 'orderUpdates',
    data: [{ order: raw(order), status, statusTimestamp: at }],
  })
  const fills = (sz: string, more: object = {}) => ({
    channel: 'userFills',
    data: {
      user: ADDRESS,
      fills: [
        {
          coin: 'BTC',
          px: '46990.0',
          sz,
          side: 'B',
          time: T + 5,
          oid: 7,
          tid: 100 + Number(sz) * 1000,
          fee: '0.1',
          feeToken: 'USDC',
          ...more,
        },
      ],
    },
  })
  const joined = ['orderUpdates', 'userFills', 'openOrders'].map((type) => ({
    channel: 'subscriptionResponse',
    data: { method: 'subscribe', subscription: { type, user: ADDRESS } },
  }))

  async function listen() {
    const all = start()
    const heard: Array<AccountOrder> = []
    const states: Array<string> = []
    all.account.watchOrders(
      (order) => heard.push(order),
      ({ is }) => states.push(is),
    )
    await until(
      () => all.net.sockets.length > 0 && all.net.socket.sent.length > 2,
    )
    all.net.socket.says(...joined)
    return { ...all, heard, states }
  }

  it('are asked for by address', async () => {
    const { net, states } = await listen()
    expect(states).toEqual(['starting', 'live'])
    expect(net.socket.sent.map((frame) => JSON.parse(frame))).toEqual(
      ['orderUpdates', 'userFills', 'openOrders'].map((type) => ({
        method: 'subscribe',
        subscription: { type, user: ADDRESS },
      })),
    )
  })

  it('make one order out of its trades and its state', async () => {
    const { net, heard } = await listen()
    net.answer('orderStatus', {
      status: 'order',
      order: { order: raw(plain), status: 'open', statusTimestamp: T },
    })
    net.socket.says(update('open'))
    await until(() => heard.length > 0)
    net.socket.says(
      fills('0.2'),
      fills('0.3', { px: '47000.0' }),
      update('filled', { sz: '0.0' }, T + 5),
    )
    expect(heard.map(({ state, filled }) => `${state} ${filled}`)).toEqual([
      'open 0',
      'open 0.2',
      'filled 0.5',
    ])
    expect(heard[2]).toMatchObject({
      averagePrice: '46996',
      fee: { amount: '0.2', currency: 'USDC' },
      type: 'limit',
      price: '47000',
    })
  })

  it('call an order filled that got only a part', async () => {
    const { net, account } = start()
    net.answer('orderStatus', {
      status: 'order',
      order: {
        order: raw({ ...plain, tif: 'Ioc', sz: '0.4' }),
        status: 'filled',
        statusTimestamp: T,
      },
    })
    net.answer('userFills', fills('0.1').data.fills)
    expect(await account.order(btc, { id: '7' })).toMatchObject({
      state: 'cancelled',
      type: 'market',
      price: null,
      filled: '0.1',
      averagePrice: '46990',
    })
  })

  it('name an order it does not have', async () => {
    const { net, account } = start()
    net.answer('orderStatus', { status: 'unknownOid' })
    expect(await account.order(btc, { ownId: 'mine' })).toBeNull()
    expect(net.sent.at(-1)?.body).toMatch(/"oid":"0x[0-9a-f]{32}"/)
  })

  it('tell the whole life of a stop for a position', async () => {
    const { net, account } = start()
    const waiting = {
      ...plain,
      side: 'A',
      sz: '0.0',
      origSz: '0.0',
      limitPx: '40500.0',
      isTrigger: true,
      triggerPx: '45000.0',
      isPositionTpsl: true,
      reduceOnly: true,
      orderType: 'Stop Market',
      tif: null,
    }
    const wentOff = {
      ...waiting,
      isTrigger: false,
      triggerPx: '0.0',
      origSz: '0.5',
      tif: 'Gtc',
      timestamp: T + 9,
    }
    net
      .answer('historicalOrders', [
        { order: raw(wentOff), status: 'filled', statusTimestamp: T + 9 },
        { order: raw(waiting), status: 'triggered', statusTimestamp: T + 9 },
        { order: raw(waiting), status: 'open', statusTimestamp: T },
      ])
      .answer('userFills', fills('0.5', { side: 'A' }).data.fills)
    expect(await account.pastOrders()).toEqual([
      {
        id: '7',
        ownId: null,
        market: btc,
        side: 'sell',
        type: 'market',
        price: null,
        trigger: { kind: 'stop', price: '45000' },
        otherTrigger: null,
        paired: false,
        reduceOnly: true,
        wholePosition: true,
        size: '0.5',
        filled: '0.5',
        averagePrice: '46990',
        fee: { amount: '0.1', currency: 'USDC' },
        state: 'filled',
        why: null,
        createdAt: T,
        updatedAt: T + 9,
      },
    ])
  })

  it('say why an order is over in a word of its own', async () => {
    const { net, account } = start()
    const rows = [
      'perpMarginRejected',
      'siblingFilledCanceled',
      'canceled',
    ].map((status, at) => ({
      order: raw({ ...plain, oid: at }),
      status,
      statusTimestamp: T - at,
    }))
    net.answer('historicalOrders', rows)
    const past = await account.pastOrders()
    expect(past.map(({ state, why }) => [state, why])).toEqual([
      ['refused', 'perpMarginRejected'],
      ['cancelled', 'siblingFilledCanceled'],
      ['cancelled', null],
    ])
  })

  it('do not make the money be asked for each time', async () => {
    const { net, account } = await listen()
    const heard: Array<Array<Balance>> = []
    net
      .answer('spotClearinghouseState', { balances: [] })
      .answer('clearinghouseState', {
        marginSummary: { accountValue: '1' },
        withdrawable: '1',
        assetPositions: [],
      })
    account.watchBalances((all) => heard.push(all))
    await until(() => heard.length > 0)
    const before = net.asked.length
    for (let n = 0; n < 20; n++) {
      net.socket.says(fills('0.1', { tid: n, oid: 50 + n }))
    }
    await until(() => heard.length > 1)
    const asked = net.sent
      .slice(before)
      .filter(({ body }) => body.includes('learinghouse'))
    expect(asked).toHaveLength(2)
  })
})
