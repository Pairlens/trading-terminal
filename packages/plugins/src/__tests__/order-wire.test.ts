// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What every exchange is actually sent.
 *
 * Two faults got past a full suite because the fake exchanges in it only saw
 * ccxt being called. On Kraken a paper order carried its `validate` flag where
 * Kraken does not read it, which is a real order. And on half the venues a stop
 * loss or a take profit went out as a plain market order, or as its own
 * opposite, and filled the moment it landed.
 *
 * So these read the message itself, for every venue, and the first test fails
 * when a venue is added without an entry here.
 */
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'bun:test'
import { placeOnWire } from '../test-utils/order-wire'
import type { WireMessage } from '../test-utils/order-wire'
import type { CcxtVenueConfig } from '../ccxt-connector/types'
import type { CcxtFuturesVenueConfig } from '../ccxt-futures-connector/futures-types'
import type { OrderParams } from '@pairlens/market-engine/types'

type Expected = {
  /** Fields the venue must be sent, or the start of the refusal. */
  [shape in Shape]: Record<string, unknown> | string
}
type Shape = 'slMarket' | 'slLimit' | 'tpMarket' | 'tpLimit'

type VenueCase = {
  futures?: boolean
  /** What makes the message a paper one, or null where paper is refused. */
  paper: ((message: WireMessage) => boolean) | null
  sell: Expected
}

const NEEDS_LIMIT = 'only accepts trigger orders with a limit price'
const NO_TRIGGERS = 'does not support trigger (TP/SL) orders'

const host = (name: string) => (m: WireMessage) => m.host === name
const header = (name: string) => (m: WireMessage) => m.headers[name] === '1'

// Every order below sells with the market at 60000: the stop loss waits at
// 57000 (limit 56900) and the take profit at 63000 (limit 62900).
const CASES: Record<string, VenueCase> = {
  binance: {
    paper: host('testnet.binance.vision'),
    sell: {
      slMarket: NEEDS_LIMIT,
      slLimit: { type: 'STOP_LOSS_LIMIT', stopPrice: '57000', price: '56900' },
      tpMarket: NEEDS_LIMIT,
      tpLimit: { type: 'TAKE_PROFIT_LIMIT', stopPrice: '63000' },
    },
  },
  okx: {
    paper: header('x-simulated-trading'),
    sell: {
      slMarket: { ordType: 'conditional', slTriggerPx: '57000', slOrdPx: '-1' },
      slLimit: { slTriggerPx: '57000', slOrdPx: '56900' },
      tpMarket: { ordType: 'conditional', tpTriggerPx: '63000', tpOrdPx: '-1' },
      tpLimit: { tpTriggerPx: '63000', tpOrdPx: '62900' },
    },
  },
  bybit: {
    paper: host('api-testnet.bybit.com'),
    sell: {
      slMarket: { triggerPrice: '57000', triggerDirection: 2 },
      slLimit: { triggerPrice: '57000', triggerDirection: 2, price: '56900' },
      tpMarket: { triggerPrice: '63000', triggerDirection: 1 },
      tpLimit: { triggerPrice: '63000', triggerDirection: 1, price: '62900' },
    },
  },
  kucoin: {
    paper: (m) => m.path.endsWith('/orders/test'),
    sell: {
      slMarket: { stop: 'loss', stopPrice: '57000' },
      slLimit: { stop: 'loss', stopPrice: '57000', price: '56900' },
      tpMarket: { stop: 'entry', stopPrice: '63000' },
      tpLimit: { stop: 'entry', stopPrice: '63000', price: '62900' },
    },
  },
  gate: {
    paper: (m) =>
      ['api-testnet.gateapi.io', 'ws-testnet.gate.com'].includes(m.host),
    sell: {
      slMarket: NEEDS_LIMIT,
      slLimit: { trigger: { price: '57000', rule: '<=', expiration: 86400 } },
      tpMarket: NEEDS_LIMIT,
      tpLimit: { trigger: { price: '63000', rule: '>=', expiration: 86400 } },
    },
  },
  kraken: {
    // `validate` counts only as a field of the order itself.
    paper: (m) => m.via === 'rest' && m.body['validate'] === 'true',
    sell: {
      slMarket: { ordertype: 'stop-loss', price: '57000' },
      slLimit: {
        ordertype: 'stop-loss-limit',
        price: '57000',
        price2: '56900',
      },
      tpMarket: { ordertype: 'take-profit', price: '63000' },
      tpLimit: {
        ordertype: 'take-profit-limit',
        price: '63000',
        price2: '62900',
      },
    },
  },
  bitvavo: {
    paper: null,
    sell: {
      slMarket: { orderType: 'stopLoss', triggerAmount: '57000' },
      slLimit: { orderType: 'stopLossLimit', triggerAmount: '57000' },
      tpMarket: { orderType: 'takeProfit', triggerAmount: '63000' },
      tpLimit: { orderType: 'takeProfitLimit', triggerAmount: '63000' },
    },
  },
  cryptocom: {
    paper: (m) => ['uat-api.3ona.co', 'uat-stream.3ona.co'].includes(m.host),
    sell: {
      slMarket: { params: { type: 'STOP_LOSS', ref_price: '57000' } },
      slLimit: { params: { type: 'STOP_LIMIT', ref_price: '57000' } },
      tpMarket: { params: { type: 'TAKE_PROFIT', ref_price: '63000' } },
      tpLimit: { params: { type: 'TAKE_PROFIT_LIMIT', ref_price: '63000' } },
    },
  },
  coinbase: {
    paper: (m) => m.path.endsWith('/orders/preview'),
    sell: {
      slMarket: NEEDS_LIMIT,
      slLimit: {
        order_configuration: {
          stop_limit_stop_limit_gtc: {
            stop_price: '57000',
            stop_direction: 'STOP_DIRECTION_STOP_DOWN',
          },
        },
      },
      tpMarket: NEEDS_LIMIT,
      tpLimit: {
        order_configuration: {
          stop_limit_stop_limit_gtc: {
            stop_price: '63000',
            stop_direction: 'STOP_DIRECTION_STOP_UP',
          },
        },
      },
    },
  },
  bitget: {
    paper: header('paptrading'),
    sell: {
      slMarket: { stopLoss: '57000', slOrderType: 'market' },
      slLimit: { stopLoss: '57000', slLimitPrice: '56900' },
      tpMarket: { takeProfit: '63000', tpOrderType: 'market' },
      tpLimit: { takeProfit: '63000', tpLimitPrice: '62900' },
    },
  },
  htx: {
    paper: null,
    sell: {
      slMarket: NEEDS_LIMIT,
      slLimit: {
        type: 'sell-stop-limit',
        'stop-price': '57000',
        operator: 'lte',
      },
      tpMarket: NEEDS_LIMIT,
      tpLimit: {
        type: 'sell-stop-limit',
        'stop-price': '63000',
        operator: 'gte',
      },
    },
  },
  bitfinex: {
    paper: null,
    sell: {
      slMarket: { type: 'EXCHANGE STOP', price: '57000' },
      slLimit: { type: 'EXCHANGE STOP LIMIT', price: '57000' },
      // No take profit type: it rests as a limit above the market.
      tpMarket: { type: 'EXCHANGE LIMIT', price: '63000' },
      tpLimit: { type: 'EXCHANGE LIMIT', price: '62900' },
    },
  },
  mexc: {
    paper: null,
    sell: {
      slMarket: NO_TRIGGERS,
      slLimit: NO_TRIGGERS,
      tpMarket: NO_TRIGGERS,
      tpLimit: NO_TRIGGERS,
    },
  },
  upbit: {
    paper: null,
    sell: {
      slMarket: NO_TRIGGERS,
      slLimit: NO_TRIGGERS,
      tpMarket: NO_TRIGGERS,
      tpLimit: NO_TRIGGERS,
    },
  },
  'binance-futures': {
    futures: true,
    // ccxt refuses Binance's futures testnet, so nothing leaves at all.
    paper: () => false,
    sell: {
      slMarket: { type: 'STOP_MARKET', triggerPrice: '57000' },
      slLimit: { type: 'STOP', triggerPrice: '57000', price: '56900' },
      tpMarket: { type: 'TAKE_PROFIT_MARKET', triggerPrice: '63000' },
      tpLimit: { type: 'TAKE_PROFIT', triggerPrice: '63000', price: '62900' },
    },
  },
  'bybit-futures': {
    futures: true,
    paper: host('api-testnet.bybit.com'),
    sell: {
      slMarket: { triggerPrice: '57000', triggerDirection: 2 },
      slLimit: { triggerPrice: '57000', triggerDirection: 2 },
      tpMarket: { triggerPrice: '63000', triggerDirection: 1 },
      tpLimit: { triggerPrice: '63000', triggerDirection: 1 },
    },
  },
  'okx-futures': {
    futures: true,
    paper: header('x-simulated-trading'),
    sell: {
      slMarket: { ordType: 'conditional', slTriggerPx: '57000', slOrdPx: '-1' },
      slLimit: { slTriggerPx: '57000', slOrdPx: '56900' },
      tpMarket: { ordType: 'conditional', tpTriggerPx: '63000', tpOrdPx: '-1' },
      tpLimit: { tpTriggerPx: '63000', tpOrdPx: '62900' },
    },
  },
  'kucoin-futures': {
    futures: true,
    paper: null,
    sell: {
      slMarket: { stop: 'down', stopPrice: '57000', reduceOnly: true },
      slLimit: { stop: 'down', stopPrice: '57000', price: '56900' },
      tpMarket: { stop: 'up', stopPrice: '63000', reduceOnly: true },
      tpLimit: { stop: 'up', stopPrice: '63000', price: '62900' },
    },
  },
  'kraken-futures': {
    futures: true,
    paper: host('demo-futures.kraken.com'),
    sell: {
      slMarket: { orderType: 'stp', stopPrice: '57000', reduceOnly: 'true' },
      slLimit: { orderType: 'stp', stopPrice: '57000', limitPrice: '56900' },
      tpMarket: { orderType: 'take_profit', stopPrice: '63000' },
      tpLimit: { orderType: 'take_profit', stopPrice: '63000' },
    },
  },
}

const sl = { triggerPrice: '57000', triggerType: 'sl' as const }
const tp = { triggerPrice: '63000', triggerType: 'tp' as const }
const EXITS: Record<Shape, Partial<OrderParams>> = {
  slMarket: { type: 'market', trigger: sl },
  slLimit: { type: 'limit', price: '56900', trigger: sl },
  tpMarket: { type: 'market', trigger: tp },
  tpLimit: { type: 'limit', price: '62900', trigger: tp },
}
const PLAIN: Record<string, Partial<OrderParams>> = {
  'market sell': { type: 'market' },
  'market buy': { side: 'buy', type: 'market' },
  'market buy in money': {
    side: 'buy',
    type: 'market',
    size: '600',
    tgtCcy: 'quote_ccy',
  },
  'limit buy': { side: 'buy', type: 'limit', price: '59000' },
}

const SRC = join(import.meta.dir, '..')
const SPOT_VENUES = join(SRC, 'ccxt-connector/venues')
const FUTURES_VENUES = join(SRC, 'ccxt-futures-connector/venues')

async function venueConfig(
  name: string,
): Promise<CcxtVenueConfig | CcxtFuturesVenueConfig> {
  const dir = CASES[name]?.futures ? FUTURES_VENUES : SPOT_VENUES
  const module = (await import(join(dir, `${name}.ts`))) as Record<
    string,
    unknown
  >
  const venue = Object.entries(module).find(([key]) =>
    key.endsWith('CcxtVenue'),
  )?.[1] as CcxtVenueConfig
  // Bitvavo wants an operator id on every order and the connector does not
  // send one yet, so ccxt refuses before there is anything to read.
  return name === 'bitvavo'
    ? { ...venue, options: { ...venue.options, options: { operatorId: 1 } } }
    : venue
}

describe('orders on the wire', () => {
  it('covers every ccxt venue', () => {
    const files = [SPOT_VENUES, FUTURES_VENUES]
      .flatMap((dir) => readdirSync(dir))
      .filter((file) => !/-(regions|exchange)\.ts$/.test(file))
      .map((file) => file.replace(/\.ts$/, ''))
    expect(Object.keys(CASES).sort()).toEqual(files.sort())
  })

  for (const [name, { futures = false, paper, sell }] of Object.entries(
    CASES,
  )) {
    describe(name, () => {
      it('marks every paper order, or sends none', async () => {
        const venue = await venueConfig(name)
        for (const [label, order] of Object.entries({ ...PLAIN, ...EXITS })) {
          if (futures && order.tgtCcy) continue
          const { sent } = await placeOnWire(
            venue,
            { mode: 'paper', ...order },
            { futures },
          )
          const real = sent.filter((message) => !paper?.(message))
          expect({ label, real }).toEqual({ label, real: [] })
        }
      })

      for (const [shape, expected] of Object.entries(sell)) {
        it(`sends the right ${shape}`, async () => {
          const { sent, result } = await placeOnWire(
            await venueConfig(name),
            { mode: 'live', ...EXITS[shape as Shape] },
            { futures },
          )
          if (typeof expected === 'string') {
            expect(sent).toEqual([])
            expect(result.error).toContain(expected)
            return
          }
          expect(sent).toHaveLength(1)
          expect(sent[0]?.body).toMatchObject(expected)
        })
      }
    })
  }

  it('says up front where an exit needs a limit price', async () => {
    // The ticket reads this from the manifest and does not start a workflow
    // whose exits would be refused after its entry has filled.
    const said: Array<string> = []
    const refused: Array<string> = []
    for (const [name, { futures, sell }] of Object.entries(CASES)) {
      if (sell.slMarket === NEEDS_LIMIT) refused.push(name)
      const dir = futures ? FUTURES_VENUES : SPOT_VENUES
      const module = (await import(join(dir, `${name}.ts`))) as Record<
        string,
        { metadata?: Record<string, unknown> } | undefined
      >
      const manifest = Object.entries(module).find(([key]) =>
        key.endsWith('Manifest'),
      )?.[1]
      expect(manifest).toBeDefined()
      if (manifest?.metadata?.triggerNeedsLimitPrice === true) said.push(name)
    }
    expect(said).toEqual(refused)
  })

  it('waits on the other side for a short', async () => {
    const buy = async (name: string, trigger: typeof sl | typeof tp) => {
      const { sent } = await placeOnWire(await venueConfig(name), {
        mode: 'live',
        side: 'buy',
        type: 'limit',
        price: '60000',
        trigger,
      })
      return sent[0]?.body
    }
    expect(await buy('htx', sl)).toMatchObject({ operator: 'gte' })
    expect(await buy('htx', tp)).toMatchObject({ operator: 'lte' })
    expect(await buy('gate', sl)).toMatchObject({ trigger: { rule: '>=' } })
  })

  it('buys for an amount of money on KuCoin', async () => {
    // KuCoin rounds it by a step that the trimmed market table used to drop,
    // and ccxt threw before anything was sent.
    const { sent } = await placeOnWire(await venueConfig('kucoin'), {
      mode: 'live',
      ...PLAIN['market buy in money'],
    })
    expect(sent[0]?.body).toMatchObject({ type: 'market', funds: '600' })
  })

  it('keeps a plain live order on the socket where the venue has one', async () => {
    for (const name of ['kraken', 'gate', 'cryptocom', 'bitvavo']) {
      const { sent } = await placeOnWire(await venueConfig(name), {
        mode: 'live',
        ...PLAIN['limit buy'],
      })
      expect(sent.map((message) => message.via)).toEqual(['socket'])
    }
  })
})
