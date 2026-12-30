// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The rehearsal, rehearsed: an exchange in memory that does what it is told,
 * and then one that gets a single thing wrong. A run that passes proves
 * something only if it would have noticed.
 */
import { describe, expect, it } from 'bun:test'
import {
  createKrakenFuturesMarketConnectorPlugin,
  createKrakenMarketConnectorPlugin,
  krakenFuturesMarketConnectorManifest,
  krakenMarketConnectorManifest,
} from '../../exchange-connector/kraken'
import {
  createKucoinFuturesMarketConnectorPlugin,
  createKucoinMarketConnectorPlugin,
  kucoinFuturesMarketConnectorManifest,
  kucoinMarketConnectorManifest,
} from '../../exchange-connector/kucoin'
import {
  coinbaseMarketConnectorManifest,
  createCoinbaseMarketConnectorPlugin,
} from '../../exchange-connector/coinbase'
import {
  createMexcMarketConnectorPlugin,
  mexcMarketConnectorManifest,
} from '../../exchange-connector/mexc'
import {
  KRAKEN_ACCOUNT,
  fakeKraken,
  krakenNo,
  krakenSays,
} from '../../test-utils/fake-kraken'
import {
  KUCOIN_ACCOUNT,
  fakeKucoin,
  kucoinNo,
  kucoinSays,
} from '../../test-utils/fake-kucoin'
import { COINBASE_ACCOUNT, fakeCoinbase } from '../../test-utils/fake-coinbase'
import { MEXC_ACCOUNT, fakeMexc } from '../../test-utils/fake-mexc'
import { readArrived } from '../../test-utils/order-reader'
import {
  REHEARSAL_ACCOUNT,
  haveLookedOver,
  pairFor,
  rehearse,
} from './rehearsal'
import type { ExchangeAnswer } from '../../test-utils/fake-exchange'
import type {
  NormalizedOrderUpdate,
  OrderParams,
} from '@pairlens/market-engine/types'
import type { PluginInstance } from '@pairlens/plugin-system/types'

const PRICE = 50_000

type Wrong = {
  /** Says that it cancelled, and does not. */
  keeps?: boolean
  /** Fills orders and tells nobody. */
  silent?: boolean
  /** Buys coins for a number that was money. */
  unit?: boolean
  /** Leaves the leverage as it was. */
  leverage?: boolean
  /** Forgets the exits of an order. */
  exits?: boolean
  /** Opens a position with an order that may only close one. */
  reduceOnly?: boolean
  /** Takes an order with an id it has seen. */
  twice?: boolean
}

type Kind = 'spot' | 'perp' | 'outcome'
/** What an answer goes for there. Nobody pays 1 for something that pays 1. */
const ODDS = 0.4

function pretendExchange(kind: Kind, wrong: Wrong = {}) {
  const money: Record<string, number> =
    kind === 'outcome' ? { USD: 5_000 } : { USDT: 5_000, BTC: 1 }
  let size = 0
  let leverage = 1
  let open: Array<NormalizedOrderUpdate> = []
  const history: Array<NormalizedOrderUpdate> = []
  const seen = new Set<string>()
  const placed: Array<OrderParams> = []
  let tell: (order: NormalizedOrderUpdate) => void = () => {}
  let count = 0

  const no = (error: string) => ({ success: false, error })
  const says = (order: NormalizedOrderUpdate) => {
    if (!wrong.silent) tell(order)
  }

  function place(order: OrderParams) {
    placed.push(order)
    const id = order.clientOrderId
    if (id && seen.has(id) && !wrong.twice) return no('Duplicate order id')
    if (id) seen.add(id)
    const { side, type, trigger, bracket, exits } = order
    const amount = Number(order.size)
    const at = Number(order.price ?? PRICE)
    const coins =
      order.tgtCcy === 'quote_ccy' && !wrong.unit ? amount / PRICE : amount
    if (side === 'buy' && kind === 'spot' && coins * at > money.USDT) {
      return no('Insufficient USDT balance')
    }
    if (kind === 'outcome' && amount * at > money.USD) {
      return no('Insufficient balance')
    }
    const row: NormalizedOrderUpdate = {
      orderId: String(++count),
      pair: order.pair,
      side,
      type,
      size: String(coins),
      price: order.price ?? '',
      fillSize: '0',
      avgPrice: '',
      status: 'live',
      fee: '0',
      feeCcy: 'USDT',
      ts: 1,
      createdAt: 1,
    }
    if (trigger || bracket) {
      const triggerPrice = trigger?.triggerPrice ?? bracket?.stopPrice
      open.push({ ...row, triggerOrder: true, triggerPrice })
      says(row)
      return { success: true, orderId: row.orderId }
    }
    const waits = kind !== 'outcome' || (side === 'buy') === at < ODDS
    if (type === 'limit' && waits) {
      open.push(row)
      says(row)
      return { success: true, orderId: row.orderId }
    }
    if (order.reduceOnly && size === 0 && !wrong.reduceOnly) {
      return no('No position to close')
    }
    const signed = side === 'buy' ? coins : -coins
    if (order.leverage && !wrong.leverage) leverage = order.leverage
    if (kind !== 'spot') size += signed
    else {
      money.BTC += signed
      money.USDT -= signed * PRICE
    }
    if (exits && !wrong.exits) {
      open.push({
        ...row,
        orderId: String(++count),
        side: side === 'buy' ? 'sell' : 'buy',
        triggerOrder: true,
      })
    }
    const filled = {
      ...row,
      status: 'filled' as const,
      fillSize: row.size,
      avgPrice: String(kind === 'outcome' ? ODDS : PRICE),
    }
    history.push(filled)
    says(filled)
    return { success: true, orderId: row.orderId }
  }

  const plugin = {
    execute: async ({ capability, params }) => {
      expect(params['credentialId']).toBe(REHEARSAL_ACCOUNT)
      switch (capability) {
        case 'market-data:history':
          return [{ close: PRICE }]
        case 'trading:balances':
          return Object.entries(money).map(([currency, total]) => ({
            currency,
            available: String(total),
            total: String(total),
            frozen: '0',
          }))
        case 'trading:positions':
          if (kind === 'outcome') {
            const row = { pairKey: pairs[kind], contracts: String(size) }
            return { positions: size === 0 ? [] : [row] }
          }
          return size === 0
            ? []
            : [
                {
                  pair: pairs[kind],
                  side: size > 0 ? 'long' : 'short',
                  contracts: Math.abs(size),
                  leverage,
                },
              ]
      }
      if (params['action'] === 'list') return { open: [...open], history }
      if (params['action'] === 'cancel') {
        const found = open.find((each) => each.orderId === params['orderId'])
        if (!found) return no('Order does not exist')
        if (!wrong.keeps) open = open.filter((each) => each !== found)
        says({ ...found, status: 'cancelled' })
        return { success: true, orderId: found.orderId }
      }
      return place(params as OrderParams)
    },
    subscribe: (_, callback) => {
      tell = callback
      return () => {
        tell = () => {}
      }
    },
  } as PluginInstance
  return {
    plugin,
    placed,
    after: () => ({ open, size, coins: money.BTC }),
    waits: (order: Partial<NormalizedOrderUpdate>) =>
      open.push({ pair: pairs[kind], ...order } as NormalizedOrderUpdate),
  }
}

const pairs = {
  spot: 'BTC-USDT',
  perp: 'BTC-USDT-USDT',
  outcome: 'KXFED-27JAN-HOLD',
}

async function run(kind: Kind, wrong?: Wrong) {
  const exchange = pretendExchange(kind, wrong)
  exchange.waits({ orderId: 'from before', side: 'buy' })
  const steps = await rehearse({
    plugin: exchange.plugin,
    market: 'pretend',
    kind,
    pair: pairs[kind],
    country: 'ES',
    brackets: kind === 'spot',
    exitsOnOrder: true,
    patienceMs: 20,
    everyMs: 1,
  })
  return { ...exchange, steps }
}

describe('a rehearsal', () => {
  it.each(['spot', 'perp', 'outcome'] as const)(
    'goes through on %s, on paper, and leaves nothing behind',
    async (kind) => {
      const { steps, placed, after } = await run(kind)
      expect(steps.filter(({ ok }) => !ok)).toEqual([])
      expect(steps.length).toBeGreaterThan(6)
      expect(new Set(placed.map(({ mode }) => mode))).toEqual(
        new Set(['paper']),
      )
      const { open, size, coins } = after()
      // What was there before is nobody's business.
      expect(open.map(({ orderId }) => orderId)).toEqual(['from before'])
      expect(size).toBe(0)
      if (kind !== 'outcome') expect(coins).toBeCloseTo(1, 5)
    },
  )

  it.each([
    ['spot', { keeps: true }, 'is still among the open orders'],
    ['spot', { silent: true }, 'no news that it is cancelled'],
    ['spot', { twice: true }, 'there are 2 orders now'],
    ['spot', { unit: true }, 'refused: Insufficient'],
    ['spot', { exits: true }, 'neither the stop loss nor'],
    ['perp', { exits: true }, 'neither the stop loss nor'],
    ['perp', { leverage: true }, 'its leverage is 1 and not 3'],
    ['perp', { reduceOnly: true }, 'it opened a short'],
    ['outcome', { keeps: true }, 'is still among the open orders'],
    ['outcome', { silent: true }, 'no news that it is cancelled'],
  ] as const)('on %s notices %o', async (kind, wrong, said) => {
    const { steps } = await run(kind, wrong)
    const [first] = steps.filter(({ ok }) => !ok)
    expect(first.info).toStartWith(said)
  })

  it('closes a position that a failed step left open', async () => {
    const { after, steps } = await run('perp', { leverage: true })
    expect(steps.at(-1)).toMatchObject({
      name: 'Nothing is left behind',
      ok: true,
    })
    expect(after().size).toBe(0)
  })

  it('takes the first pair the account can pay for', async () => {
    const { plugin } = pretendExchange('spot')
    const account = { plugin, market: 'pretend', country: 'ES' }
    const has = '5000 USDT, 1 BTC'
    expect(await pairFor(account, ['BTC-EUR', 'BTC-USDT'])).toEqual({
      pair: 'BTC-USDT',
      has,
    })
    // Not in that currency, but in what the account pays for it.
    const paid = [{ currency: 'USDC', available: '999', settles: 'USD' }]
    const european = { ...account, plugin: { execute: async () => paid } }
    expect(
      await pairFor(european as unknown as typeof account, [
        'BTC-USDT-USDT',
        'BTC-USD-USD',
      ]),
    ).toEqual({ pair: 'BTC-USD-USD', has: '999 USDC' })
    // There is some, and it does not do.
    expect(await pairFor(account, ['ETH-BTC', 'BTC-EUR'])).toEqual({
      pair: null,
      has,
    })
  })
})

describe('an exchange that only looks orders over', () => {
  const PARTS = {
    kraken: {
      kind: 'spot',
      pair: 'BTC-USDT',
      create: createKrakenMarketConnectorPlugin,
      manifest: krakenMarketConnectorManifest,
    },
    'kraken-futures': {
      kind: 'perp',
      pair: 'BTC-USD-USD',
      create: createKrakenFuturesMarketConnectorPlugin,
      manifest: krakenFuturesMarketConnectorManifest,
    },
    kucoin: {
      kind: 'spot',
      pair: 'BTC-USDT',
      create: createKucoinMarketConnectorPlugin,
      manifest: kucoinMarketConnectorManifest,
      noTriggers: true,
    },
    coinbase: {
      kind: 'spot',
      pair: 'BTC-USD',
      create: createCoinbaseMarketConnectorPlugin,
      manifest: coinbaseMarketConnectorManifest,
      stopsAtLimit: true,
    },
    mexc: {
      kind: 'spot',
      pair: 'BTC-USDT',
      create: createMexcMarketConnectorPlugin,
      manifest: mexcMarketConnectorManifest,
      noTriggers: true,
    },
    'kucoin-futures': {
      kind: 'perp',
      pair: 'BTC-USDT-USDT',
      create: createKucoinFuturesMarketConnectorPlugin,
      manifest: kucoinFuturesMarketConnectorManifest,
    },
  } as const

  const FAKES = {
    kraken: [fakeKraken, KRAKEN_ACCOUNT],
    kucoin: [fakeKucoin, KUCOIN_ACCOUNT],
    coinbase: [fakeCoinbase, COINBASE_ACCOUNT],
    mexc: [fakeMexc, MEXC_ACCOUNT],
  } as const

  async function lookOver(
    market: keyof typeof PARTS,
    answers: Record<string, ExchangeAnswer>,
  ) {
    const { create, manifest, ...about } = PARTS[market]
    const [fake, account] = FAKES[market.split('-')[0] as keyof typeof FAKES]
    const net = fake(answers)
    const plugin = create(manifest, {
      network: net.network,
      storage: { read: async () => null, write: async () => {} },
    })
    await plugin.initialize?.({
      ...account,
      credentialId: REHEARSAL_ACCOUNT,
      mode: 'paper',
    })
    try {
      const asked = { ...about, plugin, market, country: 'ES' }
      return { steps: await haveLookedOver(asked), sent: net.sent }
    } finally {
      await plugin.destroy?.()
    }
  }
  const yes = {
    '/0/private/AddOrder': krakenSays({ descr: {} }),
    add_order: { success: true, result: {} },
    '/api/v1/hf/orders/test': kucoinSays({ orderId: 'x' }),
    '/api/v1/orders/test': kucoinSays({ orderId: 'x' }),
    '/orders/preview': { errs: [] },
    '/order/test': {},
  }

  it.each([
    ['kraken', 5],
    ['kraken-futures', 5],
    ['kucoin', 3],
    ['kucoin-futures', 5],
    ['coinbase', 6],
    ['mexc', 3],
  ] as const)('is asked about each: %s', async (market, orders) => {
    const { steps, sent } = await lookOver(market, yes)
    expect(steps.filter(({ ok }) => !ok)).toEqual([])
    expect(steps).toHaveLength(orders + 1)
    expect(sent).toHaveLength(orders)
    for (const message of sent) {
      expect(readArrived(market, message).paper).toBe(true)
    }
  })

  it('may find the account too empty, and nothing else', async () => {
    const answer = (words: string) => ({
      '/0/private/AddOrder': krakenNo(words),
    })
    const poor = await lookOver('kraken', answer('EOrder:Insufficient funds'))
    expect(poor.steps.every(({ ok }) => ok)).toBe(true)
    const wrong = await lookOver('kraken', answer('EGeneral:Invalid arguments'))
    expect(wrong.steps.filter(({ ok }) => !ok)).toHaveLength(5)

    const kucoin = (code: string, words: string) => ({
      '/api/v1/hf/orders/test': kucoinNo(code, words),
    })
    const empty = await lookOver(
      'kucoin',
      kucoin('200004', 'Balance insufficient!'),
    )
    expect(empty.steps.every(({ ok }) => ok)).toBe(true)
    const bad = await lookOver('kucoin', kucoin('400100', 'Parameter Error'))
    expect(bad.steps.filter(({ ok }) => !ok)).toHaveLength(3)
  })
})
