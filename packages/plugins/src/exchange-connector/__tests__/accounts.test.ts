// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Somebody's account through the whole connector: what leaves for the exchange,
 * and what the terminal hears back. Hyperliquid is the exchange that is asked.
 */

import { afterEach, describe, expect, it } from 'bun:test'
import {
  isGeoRestrictedError,
  isProviderThrottledError,
} from '@pairlens/market-engine/errors'
import { ExchangeError } from '@pairlens/fast-exchange-connectors'
import {
  createHyperliquidMarketConnectorPlugin,
  hyperliquidMarketConnectorManifest,
} from '../hyperliquid'
import { createAccounts } from '../accounts'
import {
  HYPERLIQUID_ACCOUNT,
  fakeHyperliquid,
} from '../../test-utils/fake-hyperliquid'
import type { CexCredentials, CexSlot } from '../../cex-connector'
import type {
  Account,
  AccountOrder,
  Exchange,
  Market,
  Order,
  StreamState,
} from '@pairlens/fast-exchange-connectors'
import type { OrderResult } from '@pairlens/market-engine/types'
import type { CapabilityId } from '@pairlens/plugin-system/types'

const PAIR = 'BTC-USDC-USDC'
const T = 1_798_568_159_183
const ADDRESS = HYPERLIQUID_ACCOUNT.apiKey

let over: Array<() => unknown> = []
afterEach(async () => {
  for (const end of over) await end()
  over = []
})

const until = async (is: () => boolean) => {
  for (let i = 0; i < 400 && !is(); i++) await Bun.sleep(5)
}

const ours = { role: 'agent', data: { user: ADDRESS } }

/** A connector with a paper and a live account of the same person. */
async function start(
  answers: Parameters<typeof fakeHyperliquid>[0] = {},
  { country = 'ES', ...keys }: Record<string, string> = {},
) {
  const net = fakeHyperliquid({ userRole: ours, ...answers })
  const plugin = createHyperliquidMarketConnectorPlugin(
    hyperliquidMarketConnectorManifest,
    {
      network: net.network,
      storage: { read: async () => null, write: async () => {} },
    },
  )
  over.push(() => plugin.destroy?.())
  for (const mode of ['paper', 'live'] as const) {
    await plugin.initialize?.({
      ...HYPERLIQUID_ACCOUNT,
      ...keys,
      credentialId: mode,
      mode,
      country,
    })
  }
  const about = (capability: CapabilityId, params: object) => ({
    capability,
    params: { credentialId: 'live', ...params },
    context: {
      pair: PAIR,
      market: 'hyperliquid',
      timeframe: '1m',
      mode: 'live' as const,
      country,
    },
  })
  const ask = (capability: CapabilityId, params: object = {}) =>
    plugin.execute(about(capability, params)) as Promise<any>
  return {
    ...net,
    plugin,
    ask,
    order: (order: object, mode: 'live' | 'paper' = 'live') =>
      ask('trading:orders', {
        action: 'place',
        credentialId: mode,
        market: 'hyperliquid',
        pair: PAIR,
        mode,
        side: 'buy',
        type: 'limit',
        size: '0.01',
        price: '59000',
        tgtCcy: 'contracts',
        clientOrderId: 'c'.repeat(32),
        ...order,
      }),
    listen: () => {
      const heard: Array<any> = []
      const stop = plugin.subscribe!(about('trading:orders', {}), (said) =>
        heard.push(said),
      )
      return { heard, stop }
    },
    actions: () => net.sent.map(({ body }) => body['action'] as any),
  }
}

const took = (...statuses: Array<object>) => ({
  status: 'ok',
  response: { type: 'order', data: { statuses } },
})
const resting = { resting: { oid: 77 } }

describe('an order', () => {
  it('leaves whole, with our own id and nothing we did not say', async () => {
    const { order, sent } = await start({ order: took(resting) })
    expect(await order({})).toEqual({ success: true, orderId: '77' })
    expect(sent).toHaveLength(1)
    expect(sent[0]?.host).toBe('api.hyperliquid.xyz')
    expect(sent[0]?.body['action']).toEqual({
      type: 'order',
      orders: [
        {
          a: 0,
          b: true,
          p: '59000',
          s: '0.01',
          r: false,
          t: { limit: { tif: 'Gtc' } },
          c: `0x${'c'.repeat(32)}`,
        },
      ],
      grouping: 'na',
    })
  })

  it('never gets worse or bigger when it has a digit too many', async () => {
    const { order, actions } = await start({ order: took(resting) })
    await order({ price: '59000.7', size: '0.0123456' })
    await order({ side: 'sell', price: '59000.2' })
    const [buy, sell] = actions().map(({ orders }) => orders[0])
    expect(buy).toMatchObject({ p: '59000', s: '0.01234' })
    expect(sell).toMatchObject({ p: '59001', s: '0.01' })
  })

  it('at market says what it filled', async () => {
    const filled = { filled: { oid: 78, totalSz: '0.01', avgPx: '60001' } }
    const { order, actions } = await start({ order: took(filled) })
    expect(await order({ type: 'market', price: undefined })).toEqual({
      success: true,
      orderId: '78',
      filled: 0.01,
    })
    expect(actions()[0].orders[0].t).toEqual({ limit: { tif: 'Ioc' } })
  })

  it('tells when it went without its stop', async () => {
    const { order } = await start({
      order: took(resting, { error: 'Invalid TP/SL price.' }),
    })
    const exits = { stopPrice: '50000' }
    expect(await order({ exits })).toEqual({
      success: true,
      orderId: '77',
      without: 'Invalid TP/SL price.',
    })
  })

  it('on a paper account goes to the test network, with its numbers', async () => {
    const universe = ['ETH', 'BTC'].map((name) => ({
      name,
      szDecimals: 5,
      maxLeverage: 40,
    }))
    const { order, sent } = await start({
      order: took(resting),
      meta: (_, host) => ({
        universe: host.includes('testnet') ? universe : universe.slice(1),
      }),
    })
    await order({}, 'paper')
    await order({}, 'live')
    expect(
      sent.map(({ host, body }) => [host, (body['action'] as any).orders[0].a]),
    ).toEqual([
      ['api.hyperliquid-testnet.xyz', 1],
      ['api.hyperliquid.xyz', 0],
    ])
  })

  it('sets the leverage first, and does not go without it', async () => {
    const all = await start({ order: took(resting) })
    expect((await all.order({ leverage: 5 })).success).toBe(true)
    expect(all.actions().map(({ type }) => type)).toEqual([
      'updateLeverage',
      'order',
    ])

    const none = await start({
      updateLeverage: { status: 'err', response: 'Too much open' },
    })
    const refused = await none.order({ leverage: 5 })
    expect(refused).toMatchObject({ success: false })
    expect(refused.error).toContain('Too much open')
    expect(none.actions().map(({ type }) => type)).toEqual(['updateLeverage'])
  })

  it('that cannot go leaves the leverage alone', async () => {
    const { order, sent } = await start()
    const { success, error } = await order({ leverage: 5, size: '0.000001' })
    expect(success).toBe(false)
    expect(error).toContain('above zero')
    expect(sent).toEqual([])
  })

  it('that waits and would open is told what to do', async () => {
    const { order, sent } = await start()
    const { error } = await order({
      type: 'market',
      price: undefined,
      trigger: { triggerPrice: '50000', triggerType: 'sl' },
    })
    expect(error).toContain('Make it reduce-only')
    expect(sent).toEqual([])
  })

  it('comes back with the words of the exchange', async () => {
    const said = 'Order must have minimum value of $10.'
    const { order } = await start({ order: took({ error: said }) })
    const { success, error } = await order({})
    expect(success).toBe(false)
    expect(error).toContain('minimum value of $10')
  })

  it('that opens does not go out from the US, and one that closes does', async () => {
    const { ask, order, sent } = await start(
      {
        order: took(resting),
        cancel: took(),
        frontendOpenOrders: [],
        historicalOrders: [],
      },
      { country: 'US' },
    )
    const no = await order({}).catch((error: unknown) => error)
    expect(isGeoRestrictedError(no)).toBe(true)
    expect(sent).toEqual([])
    expect((await order({ reduceOnly: true })).success).toBe(true)
    const waiting = { action: 'cancel', orderId: '77', pair: PAIR }
    expect((await ask('trading:orders', waiting)).success).toBe(true)
    expect(await ask('trading:orders', { action: 'list' })).toEqual({
      open: [],
      history: [],
    })
  })
})

describe('a cancel', () => {
  it('names the order, on the network it is on', async () => {
    const { ask, sent } = await start({ cancel: took() })
    expect(
      await ask('trading:orders', {
        action: 'cancel',
        orderId: '77',
        pair: PAIR,
        credentialId: 'paper',
      }),
    ).toEqual({ success: true, orderId: '77' })
    expect(sent[0]?.host).toBe('api.hyperliquid-testnet.xyz')
    expect(sent[0]?.body['action']).toEqual({
      type: 'cancel',
      cancels: [{ a: 0, o: 77 }],
    })
  })
})

describe('what an account has', () => {
  const row = {
    coin: 'BTC',
    side: 'B',
    limitPx: '59000.0',
    sz: '0.3',
    origSz: '0.5',
    oid: 7,
    timestamp: T,
    cloid: null,
    orderType: 'Limit',
    tif: 'Gtc',
    isTrigger: false,
    triggerPx: '0.0',
    isPositionTpsl: false,
    reduceOnly: false,
  }
  const stop = {
    ...row,
    oid: 8,
    side: 'A',
    sz: '0.5',
    limitPx: '45000.0',
    orderType: 'Stop Market',
    isTrigger: true,
    triggerPx: '50000.0',
    reduceOnly: true,
  }
  const filled = {
    coin: 'BTC',
    px: '58990.0',
    sz: '0.2',
    side: 'B',
    time: T,
    oid: 7,
    tid: 1,
    fee: '0.1',
    feeToken: 'USDC',
  }

  it('is its orders, open and over', async () => {
    const { ask } = await start({
      frontendOpenOrders: [row, stop],
      historicalOrders: [
        { order: { ...row, oid: 9 }, status: 'canceled', statusTimestamp: T },
      ],
      userFills: [filled, { ...filled, oid: 9, tid: 2 }],
    })
    const { open, history } = await ask('trading:orders', { action: 'list' })
    expect(open).toEqual([
      {
        orderId: '7',
        pair: PAIR,
        side: 'buy',
        type: 'limit',
        size: '0.5',
        price: '59000',
        fillSize: '0.2',
        avgPrice: '58990',
        status: 'partially_filled',
        fee: '0.1',
        feeCcy: 'USDC',
        ts: T,
        createdAt: T,
      },
      expect.objectContaining({
        orderId: '8',
        side: 'sell',
        type: 'market',
        status: 'live',
        triggerOrder: true,
        triggerPrice: '50000',
      }),
    ])
    // A part of it filled before it was taken back, and that part counts.
    expect(history).toEqual([
      expect.objectContaining({
        orderId: '9',
        status: 'cancelled',
        fillSize: '0.2',
      }),
    ])
  })

  it('is its money and its positions', async () => {
    const { ask } = await start({
      spotClearinghouseState: { balances: [] },
      clearinghouseState: {
        marginSummary: { accountValue: '1234.5' },
        withdrawable: '34.4',
        assetPositions: [
          {
            position: {
              coin: 'BTC',
              szi: '-0.5',
              leverage: { type: 'isolated', value: 20 },
              entryPx: '47930.0',
              positionValue: '24000.0',
              unrealizedPnl: '-35.0',
              liquidationPx: null,
              marginUsed: '1200.0',
            },
          },
        ],
      },
    })
    expect(await ask('trading:balances')).toEqual([
      {
        currency: 'USDC',
        total: '1234.5',
        available: '34.4',
        frozen: '1200.1',
      },
    ])
    // No liquidation price is not a price of nothing.
    expect(await ask('trading:positions')).toEqual([
      {
        pair: PAIR,
        side: 'short',
        contracts: 0.5,
        contractSize: 1,
        marginMode: 'isolated',
        entryPrice: 47930,
        markPrice: 48000,
        leverage: 20,
        unrealizedPnl: -35,
        notionalUsd: 24000,
        collateral: 1200,
      },
    ])
  })

  it('is not nothing when nobody answers', async () => {
    const busy = new Response('', {
      status: 429,
      headers: { 'Retry-After': '0' },
    })
    const { ask } = await start({
      clearinghouseState: busy,
      spotClearinghouseState: busy,
    })
    for (const what of ['trading:balances', 'trading:positions'] as const) {
      const error = await ask(what).catch((no: unknown) => no)
      expect(isProviderThrottledError(error)).toBe(true)
    }
  })
})

describe('a key', () => {
  const list = async (answers: object, keys: Record<string, string> = {}) => {
    const all = await start(
      { frontendOpenOrders: [], historicalOrders: [], ...answers },
      keys,
    )
    const read = () =>
      all.ask('trading:orders', { action: 'list' }).then(
        () => 'fine',
        (error: Error) => error.message,
      )
    return { ...all, read }
  }

  it('that has run out says so before the first order', async () => {
    const { read } = await list({ userRole: { role: 'missing' } })
    const said = await read()
    expect(said).toContain('does not know this API wallet')
    expect(said).toContain('Make a new API wallet')
  })

  it('is asked about once', async () => {
    const { read, asked } = await list({})
    expect(await read()).toBe('fine')
    expect(await read()).toBe('fine')
    expect(asked.filter(({ type }) => type === 'userRole')).toHaveLength(1)
  })

  it('that is none is explained, and is in no message', async () => {
    const { read, order, listen } = await list({}, { apiSecret: 'abc123' })
    expect(await read()).toContain('64 letters')
    const { error } = await order({})
    expect(error).toContain('64 letters')
    expect(error).not.toContain('abc123')
    // Somebody who listens hears that nothing comes.
    expect(listen().heard).toEqual([
      { type: 'feed', state: 'down', since: expect.any(Number) },
    ])
  })
})

describe('listening', () => {
  const joined = ['orderUpdates', 'userFills', 'openOrders'].map((type) => ({
    channel: 'subscriptionResponse',
    data: { method: 'subscribe', subscription: { type, user: ADDRESS } },
  }))
  const update = {
    channel: 'orderUpdates',
    data: [
      {
        order: {
          coin: 'BTC',
          side: 'B',
          limitPx: '59000.0',
          sz: '0.5',
          origSz: '0.5',
          oid: 7,
          timestamp: T,
        },
        status: 'open',
        statusTimestamp: T,
      },
    ],
  }
  const money = {
    spotClearinghouseState: { balances: [] },
    clearinghouseState: {
      marginSummary: { accountValue: '1' },
      withdrawable: '1',
      assetPositions: [],
    },
  }

  it('says nothing about a feed that is well', async () => {
    const all = await start({
      ...money,
      orderStatus: { status: 'unknownOid' },
    })
    const { heard } = all.listen()
    await until(() => (all.sockets[0]?.sent.length ?? 0) > 2)
    for (const frame of [...joined, update]) all.sockets[0]?.says(frame)
    await until(() => heard.length > 0)
    expect(heard).toEqual([
      expect.objectContaining({ orderId: '7', status: 'live', pair: PAIR }),
    ])
  })

  it('says since when it was cut off, and when it is back', async () => {
    const all = await start(money)
    const { heard } = all.listen()
    await until(() => (all.sockets[0]?.sent.length ?? 0) > 2)
    for (const frame of joined) all.sockets[0]?.says(frame)
    all.sockets[0]?.drops()
    await until(() => heard.length > 0)
    expect(heard).toEqual([
      { type: 'feed', state: 'down', since: expect.any(Number) },
    ])
    await until(() => (all.sockets[1]?.sent.length ?? 0) > 2)
    for (const frame of joined) all.sockets[1]?.says(frame)
    await until(() => heard.length > 1)
    expect(heard[1]).toEqual({ ...heard[0], state: 'up' })
  })
})

// What no exchange can be made to say in a test, from an account that does.

function accountThat(account: Partial<Account>, askAgainMs = 5) {
  let made = 0
  let closed = 0
  const accounts = createAccounts({
    name: 'Pretend',
    kind: 'perp',
    pastIsPerMarket: false,
    marketOf: () => ({ base: 'BTC', quote: 'USD', settle: 'USD' }),
    keyOf: () => ({}),
    aboutKey: (words) => `${words}. Make a new one`,
    askAgainMs,
    exchange: () =>
      ({
        setRegion: () => {},
        market: async () => ({
          id: 'BTC',
          price: { step: '1' },
          size: { step: '1' },
          contractSize: 0.01,
        }),
        connect: () => {
          made++
          return { ...account, close: () => closed++ }
        },
      }) as unknown as Exchange,
  })
  const slot = {
    id: 'one',
    credentials: { apiKey: 'k', apiSecret: 'very-secret-words' },
    mode: 'live',
    country: 'ES',
  } as unknown as CexSlot<CexCredentials>
  const order = {
    market: 'pretend',
    pair: 'BTC-USD-USD',
    side: 'buy',
    type: 'limit',
    size: '3',
    price: '10',
    mode: 'live',
  } as unknown as Parameters<typeof accounts.placeOrder>[0]
  return {
    accounts,
    slot,
    place: () => accounts.placeOrder(order, slot) as Promise<OrderResult>,
    cancel: () =>
      accounts.cancelOrder('1', order.pair, slot) as Promise<OrderResult>,
    made: () => made,
    closed: () => closed,
  }
}

const lost = new ExchangeError('network', 'pretend', 'Pretend did not answer')

describe('an answer that got lost', () => {
  it('says so when nobody knows, instead of "try again"', async () => {
    const { place, cancel } = accountThat({
      placeOrder: async () => ({ state: 'unknown', error: lost }),
      cancelOrder: async () => ({ state: 'unknown', error: lost }),
    })
    const placed = await place()
    expect(placed).toMatchObject({ success: false, unsure: true })
    expect(placed.error).toContain('look at your open orders and positions')
    expect(placed.error).toContain('before you place it again')
    const cancelled = await cancel()
    expect(cancelled.error).toContain('before you cancel it again')
  })

  it('says that nothing arrived when the exchange knows of none', async () => {
    const { place } = accountThat({
      placeOrder: async () => ({ state: 'refused', error: lost }),
    })
    const { error, unsure } = await place()
    expect(error).toContain('The order did not arrive there')
    expect(unsure).toBeUndefined()
  })
})

describe('a contract of a hundredth', () => {
  it('is counted in contracts on the way in and out', async () => {
    let asked: unknown
    const { place } = accountThat({
      placeOrder: async ({ size }) => {
        asked = size
        return {
          state: 'accepted',
          id: '1',
          filled: '0.02',
          averagePrice: '10',
          exitsRefused: null,
        }
      },
    })
    const { filled } = await place()
    expect(asked).toEqual({ contracts: '3' })
    expect(filled).toBe(2)
  })
})

describe('a test network where a contract is something else', () => {
  /** A ten thousandth of a coin on the exchange, and a whole one in here. */
  function start() {
    const market = (contractSize: number) =>
      ({
        id: 'BTC',
        kind: 'perp',
        base: 'BTC',
        quote: 'USD',
        settle: 'USD',
        price: { step: '1' },
        size: { step: contractSize === 1 ? '0.0001' : '1' },
        contractSize,
      }) as unknown as Market
    const sizes: Array<unknown> = []
    let tell: (order: AccountOrder) => void = () => {}
    const order = {
      id: '1',
      market: market(1),
      side: 'buy',
      type: 'market',
      size: '0.03',
      filled: '0.01',
      state: 'open',
    } as unknown as AccountOrder
    const account = {
      placeOrder: async ({ size }: Order) => {
        sizes.push(size)
        return {
          state: 'accepted',
          id: '1',
          filled: '0.03',
          exitsRefused: null,
        }
      },
      check: async () => null,
      openOrders: async () => [order],
      pastOrders: async () => [order],
      positions: async () => [{ market: market(1), side: 'long', size: 0.03 }],
      watchOrders: (hear: typeof tell) => {
        tell = hear
        return () => {}
      },
      watchBalances: () => () => {},
    } as unknown as Account
    const accounts = createAccounts({
      name: 'Pretend',
      kind: 'perp',
      pastIsPerMarket: false,
      marketOf: () => ({ base: 'BTC', quote: 'USD', settle: 'USD' }),
      keyOf: () => ({}),
      aboutKey: (words) => words,
      exchange: (mode) =>
        ({
          setRegion: () => {},
          market: async () => market(mode === 'paper' ? 1 : 0.0001),
          markets: async () => [market(mode === 'paper' ? 1 : 0.0001)],
          connect: () => account,
        }) as unknown as Exchange,
    })
    const slot = {
      mode: 'paper',
      credentials: {},
    } as unknown as CexSlot<CexCredentials>
    return { accounts, slot, sizes, order, says: () => tell(order) }
  }

  it('counts contracts the way the screens do', async () => {
    const { accounts, slot, sizes } = start()
    const placed = await accounts.placeOrder(
      {
        market: 'pretend',
        pair: 'BTC-USD-USD',
        side: 'buy',
        type: 'market',
        size: '300',
        tgtCcy: 'contracts',
        mode: 'paper',
      } as unknown as Parameters<typeof accounts.placeOrder>[0],
      slot,
    )
    // 300 whole coins would be a hundred thousand times too many.
    expect(sizes).toEqual([{ coins: '0.03' }])
    expect(placed).toMatchObject({ success: true, filled: 300 })
  })

  it('and tells of orders and positions in the same ones', async () => {
    const { accounts, slot, says } = start()
    const row = { size: '300', fillSize: '100' }
    expect(await accounts.fetchOpenOrders(slot)).toMatchObject([row])
    expect(await accounts.fetchOrderHistory(slot)).toMatchObject([row])
    expect(await accounts.fetchPositions!(slot)).toMatchObject([
      { contracts: 300, contractSize: 0.0001 },
    ])
    const heard: Array<unknown> = []
    const feed = accounts.createPrivateWsClient(slot)
    feed.connect(
      {},
      '',
      '' as never,
      (said) => heard.push(said),
      () => {},
    )
    says()
    await Bun.sleep(1)
    expect(heard).toMatchObject([row])
    feed.destroy()
    says()
    await Bun.sleep(1)
    expect(heard).toHaveLength(1)
  })
})

describe('an account', () => {
  it('is opened once and closed when it is let go', async () => {
    const all = accountThat({ balances: async () => [] })
    await all.accounts.fetchBalances(all.slot)
    await all.accounts.fetchBalances(all.slot)
    expect([all.made(), all.closed()]).toEqual([1, 0])
    all.accounts.release?.(all.slot)
    expect(all.closed()).toBe(1)
  })

  it('never says its key, whatever went wrong', async () => {
    const { place } = accountThat({
      placeOrder: async () => {
        throw new Error('bad key very-secret-words')
      },
    })
    const { error } = await place()
    expect(error).toContain('bad key')
    expect(error).not.toContain('very-secret-words')
  })

  it('whose feed was refused is asked again, and misses nothing', async () => {
    const tells: Array<(state: StreamState) => void> = []
    const { accounts, slot } = accountThat({
      watchOrders: (_, onState) => {
        tells.push(onState!)
        return () => {}
      },
      watchBalances: () => () => {},
    })
    const heard: Array<any> = []
    const client = accounts.createPrivateWsClient(slot)
    over.push(() => client.destroy())
    client.connect(
      slot.credentials,
      'ES',
      false,
      (said) => heard.push(said),
      () => {},
    )
    tells[0]?.({ is: 'refused', error: lost })
    await until(() => tells.length > 1)
    tells[1]?.({ is: 'refused', error: lost })
    await until(() => tells.length > 2)
    tells[2]?.({ is: 'live' })
    expect(heard.map(({ state }) => state)).toEqual(['down', 'up'])
    expect(heard[1].since).toBe(heard[0].since)
  })
})
