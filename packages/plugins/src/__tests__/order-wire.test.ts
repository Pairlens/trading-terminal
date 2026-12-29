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
 * A third one is the size. Several venues read the size of a market buy as
 * money, and coins sent there buy the wrong amount: 1000 DOGE for 1000 USDT.
 *
 * So these read the message itself, for every venue, and the first test fails
 * when a venue is added without an entry here.
 */
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'bun:test'
import { cancelOnWire, placeOnWire } from '../test-utils/order-wire'
import type { WireAccount, WireMessage } from '../test-utils/order-wire'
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
  /** A stop loss and a take profit as one order, where the venue takes it. */
  bracket?: Record<string, unknown>
  /**
   * A buy at 60000 that brings both exits, as a limit and as a market order.
   * Missing where the venue does not take them.
   */
  exits?: { limit: Record<string, unknown>; market: object | string }
}

const NEEDS_LIMIT = 'only accepts trigger orders with a limit price'
const NO_TRIGGERS = 'does not support trigger (TP/SL) orders'
const LIMIT_ONLY = 'only along with a limit order'

/** Both close at market, which OKX writes as a price of -1. */
const OKX_EXITS = {
  attachAlgoOrds: [
    {
      slTriggerPx: '57000',
      slOrdPx: '-1',
      tpTriggerPx: '63000',
      tpOrdPx: '-1',
    },
  ],
}
/** `Partial`: for what this order buys, not for the whole position. */
const BYBIT_PERP_EXITS = {
  stopLoss: '57000',
  takeProfit: '63000',
  tpslMode: 'Partial',
}

/** Gate takes no waiting order without an end. In seconds, thirty days. */
const MONTH = 2_592_000

const host = (name: string) => (m: WireMessage) => m.host === name
const header = (name: string) => (m: WireMessage) => m.headers[name] === '1'

// Every order below sells with the market at 60000: the stop loss waits at
// 57000 (limit 56900) and the take profit at 63000 (limit 62900).
const CASES: Record<string, VenueCase> = {
  binance: {
    paper: host('testnet.binance.vision'),
    sell: {
      slMarket: { type: 'STOP_LOSS', stopPrice: '57000', quantity: '10' },
      slLimit: { type: 'STOP_LOSS_LIMIT', stopPrice: '57000', price: '56900' },
      tpMarket: { type: 'TAKE_PROFIT', stopPrice: '63000', quantity: '10' },
      tpLimit: { type: 'TAKE_PROFIT_LIMIT', stopPrice: '63000' },
    },
    bracket: {
      side: 'SELL',
      quantity: '10',
      aboveType: 'LIMIT_MAKER',
      abovePrice: '63000',
      belowType: 'STOP_LOSS',
      belowStopPrice: '57000',
      newOrderRespType: 'RESULT',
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
    exits: {
      limit: { ordType: 'limit', px: '60000', ...OKX_EXITS },
      market: { ordType: 'market', ...OKX_EXITS },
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
    exits: {
      limit: {
        orderType: 'Limit',
        price: '60000',
        stopLoss: '57000',
        slOrderType: 'Market',
        takeProfit: '63000',
        tpOrderType: 'Market',
      },
      market: LIMIT_ONLY,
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
      // Gate wants a price even where it sells at market.
      slMarket: {
        trigger: { price: '57000', rule: '<=', expiration: MONTH },
        put: { type: 'market', side: 'sell', amount: '10', price: '54150' },
      },
      slLimit: { trigger: { price: '57000', rule: '<=', expiration: MONTH } },
      tpMarket: {
        trigger: { price: '63000', rule: '>=', expiration: MONTH },
        put: { type: 'market', side: 'sell', amount: '10', price: '59850' },
      },
      tpLimit: { trigger: { price: '63000', rule: '>=', expiration: MONTH } },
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
    bracket: {
      side: 'SELL',
      order_configuration: {
        trigger_bracket_gtc: {
          base_size: '10',
          limit_price: '63000',
          stop_trigger_price: '57000',
        },
      },
    },
  },
  bitget: {
    paper: header('paptrading'),
    sell: {
      // Only the size of the order, not the whole position.
      slMarket: {
        stopLoss: '57000',
        slOrderType: 'market',
        slTriggerBy: 'market',
        tpslMode: 'partial',
      },
      slLimit: { stopLoss: '57000', slLimitPrice: '56900' },
      tpMarket: { takeProfit: '63000', tpOrderType: 'market' },
      tpLimit: { takeProfit: '63000', tpLimitPrice: '62900' },
    },
  },
  htx: {
    paper: null,
    sell: {
      slMarket: {
        accountId: 7,
        orderType: 'market',
        orderSide: 'sell',
        orderSize: '10',
        stopPrice: '57000',
        timeInForce: 'ioc',
      },
      slLimit: {
        orderType: 'limit',
        orderPrice: '56900',
        stopPrice: '57000',
        timeInForce: 'gtc',
      },
      tpMarket: { orderType: 'market', stopPrice: '63000' },
      tpLimit: { orderType: 'limit', orderPrice: '62900', stopPrice: '63000' },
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
    paper: host('demo-fapi.binance.com'),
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
    exits: {
      limit: { orderType: 'Limit', price: '60000', ...BYBIT_PERP_EXITS },
      market: { orderType: 'Market', ...BYBIT_PERP_EXITS },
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
    exits: {
      limit: { ordType: 'limit', px: '60000', ...OKX_EXITS },
      market: { ordType: 'market', ...OKX_EXITS },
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
const BRACKET: Partial<OrderParams> = {
  type: 'market',
  bracket: { stopPrice: '57000', targetPrice: '63000' },
}
const WITH_EXITS: Partial<OrderParams> = {
  side: 'buy',
  type: 'limit',
  price: '60000',
  exits: { stopPrice: '57000', targetPrice: '63000' },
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
  return venue
}

/** The id the terminal gives every order, which some venues are picky about. */
const ORDER_ID = '0123456789abcdef0123456789abcdef'

const NO_MONEY = 'size the order in BTC'

/**
 * A market buy of 0.01 BTC and one of 600 in money, at 60000. Which field a
 * venue takes each in, and whether that field holds coins or money.
 */
const BUYS: Record<
  string,
  { coins: Record<string, unknown>; money: Record<string, unknown> | string }
> = {
  binance: { coins: { quantity: '0.01' }, money: { quoteOrderQty: '600' } },
  okx: {
    coins: { sz: '0.01', tgtCcy: 'base_ccy' },
    money: { sz: '600', tgtCcy: 'quote_ccy' },
  },
  // Without a `marketUnit` ByBit reads the size of a market buy as money.
  bybit: {
    coins: { qty: '0.01', marketUnit: 'baseCoin' },
    money: { qty: '600' },
  },
  kucoin: { coins: { size: '0.01' }, money: { funds: '600' } },
  // Money both times on these five: coins are converted at the last price.
  gate: { coins: { amount: '600' }, money: { amount: '600' } },
  bitget: { coins: { qty: '600' }, money: { qty: '600' } },
  htx: { coins: { amount: '600' }, money: { amount: '600' } },
  upbit: {
    coins: { ord_type: 'price', price: '600' },
    money: { ord_type: 'price', price: '600' },
  },
  coinbase: {
    coins: {
      order_configuration: { market_market_ioc: { quote_size: '600' } },
    },
    money: {
      order_configuration: { market_market_ioc: { quote_size: '600' } },
    },
  },
  bitfinex: { coins: { amount: '0.01' }, money: NO_MONEY },
  cryptocom: { coins: { quantity: '0.01' }, money: NO_MONEY },
  mexc: { coins: { quantity: '0.01' }, money: { quoteOrderQty: '600' } },
  bitvavo: { coins: { amount: '0.01' }, money: { amountQuote: '600' } },
  kraken: {
    coins: { order_qty: 0.01 },
    money: { volume: '600', oflags: 'viqc' },
  },
}

/** Where the order sits inside a frame on the venues that place by socket. */
function orderOf({ body }: WireMessage): Record<string, any> {
  const payload = body['payload'] as { req_param?: object } | undefined
  return (payload?.req_param ?? body['params'] ?? body) as Record<string, any>
}

describe('the size of a market buy', () => {
  it('covers every spot venue', () => {
    const spot = Object.keys(CASES).filter((name) => !CASES[name]?.futures)
    expect(Object.keys(BUYS).sort()).toEqual(spot.sort())
  })

  const buy = async (
    name: string,
    order: Partial<OrderParams>,
    account?: WireAccount,
  ) =>
    placeOnWire(
      await venueConfig(name),
      {
        mode: 'live',
        side: 'buy',
        type: 'market',
        clientOrderId: ORDER_ID,
        ...order,
      },
      { account },
    )
  const COINS = { size: '0.01', tgtCcy: 'base_ccy' } as const
  const MONEY = { size: '600', tgtCcy: 'quote_ccy' } as const

  for (const [name, { coins, money }] of Object.entries(BUYS)) {
    it(`is what was asked for on ${name}`, async () => {
      const inCoins = await buy(name, COINS)
      expect(inCoins.sent).toHaveLength(1)
      expect(orderOf(inCoins.sent[0])).toMatchObject(coins)

      const inMoney = await buy(name, MONEY)
      if (typeof money === 'string') {
        expect(inMoney.sent).toEqual([])
        expect(inMoney.result.error).toContain(money)
        return
      }
      expect(inMoney.sent).toHaveLength(1)
      expect(orderOf(inMoney.sent[0])).toMatchObject(money)
    })
  }

  it('is money on a classic Bitget account too', async () => {
    for (const order of [COINS, MONEY]) {
      const { sent } = await buy('bitget', order, 'classic')
      expect(sent.map((message) => message.path)).toEqual([
        '/api/v2/spot/trade/place-order',
      ])
      expect(sent[0]?.body).toMatchObject({ size: '600' })
    }
  })

  it('is refused in coins on a classic ByBit account', async () => {
    // It has no field for the unit, so coins would be spent as money.
    const { sent, result } = await buy('bybit', COINS, 'classic')
    expect(sent).toEqual([])
    expect(result.error).toContain('sizes market buys in the quote asset')

    const inMoney = await buy('bybit', MONEY, 'classic')
    expect(inMoney.sent[0]?.body).toMatchObject({ qty: '600' })
  })

  it('has an order id each venue takes', async () => {
    const id = async (name: string, field: string) =>
      orderOf((await buy(name, COINS)).sent[0])[field]
    // 28 characters after the prefix at most, and a UUID.
    expect(await id('gate', 'text')).toBe(`t-${ORDER_ID.slice(0, 28)}`)
    expect(await id('bitvavo', 'clientOrderId')).toBe(
      '01234567-89ab-cdef-0123-456789abcdef',
    )
  })
})

describe('Bitvavo', () => {
  it('is told who places and who cancels', async () => {
    // It wants an operator id on both, and ccxt sends neither without one.
    const venue = await venueConfig('bitvavo')
    const place = await placeOnWire(venue, { mode: 'live' })
    const cancel = await cancelOnWire(venue, 'an-order')
    expect(place.sent[0]?.body).toMatchObject({ operatorId: 1 })
    expect(cancel.sent[0]?.body).toMatchObject({
      action: 'privateCancelOrder',
      orderId: 'an-order',
      operatorId: 1,
    })
  })
})

describe('HTX', () => {
  const EXIT_ID = 'a1b2c3'

  it('does not wait for a price that is already passed', async () => {
    // HTX reads the direction off the market: a stop loss at 61000 with the
    // market at 60000 would sell when the price goes UP to 61000.
    const venue = await venueConfig('htx')
    for (const [triggerType, triggerPrice] of [
      ['sl', '61000'],
      ['tp', '59000'],
    ] as const) {
      const { sent, result } = await placeOnWire(venue, {
        mode: 'live',
        trigger: { triggerPrice, triggerType },
      })
      expect(sent).toEqual([])
      expect(result.error).toContain('already past')
    }
  })

  it('goes by our id, because a waiting order has no other', async () => {
    const venue = await venueConfig('htx')
    const place = await placeOnWire(venue, {
      mode: 'live',
      clientOrderId: EXIT_ID,
      ...EXITS.slMarket,
    })
    expect(place.sent[0]?.body).toMatchObject({ clientOrderId: EXIT_ID })
    const cancel = await cancelOnWire(venue, EXIT_ID, { trigger: true })
    expect(cancel.sent[0]).toMatchObject({
      path: '/v2/algo-orders/cancellation',
      body: { clientOrderIds: [EXIT_ID] },
    })
    // A number is a stop limit from before, which cancels like any order.
    const old = await cancelOnWire(venue, '1234567', { trigger: true })
    expect(old.sent[0]?.path).toBe('/v1/order/orders/1234567/submitcancel')
  })
})

describe('Coinbase', () => {
  it('cancels an exit with nothing but its id', async () => {
    const venue = await venueConfig('coinbase')
    const { sent } = await cancelOnWire(venue, 'an-exit', { trigger: true })
    expect(sent[0]?.body).toEqual({ order_ids: ['an-exit'] })
  })
})

describe('exits on a classic Bitget account', () => {
  it('wait as a plan order', async () => {
    // ccxt throws on `stopLossPrice` there, and drops `triggerPrice` on a
    // unified account, so neither name works for both.
    const { sent } = await placeOnWire(
      await venueConfig('bitget'),
      { mode: 'live', ...EXITS.slMarket },
      { account: 'classic' },
    )
    expect(sent.map((message) => message.path)).toEqual([
      '/api/v2/spot/trade/place-plan-order',
    ])
    expect(sent[0]?.body).toMatchObject({
      triggerPrice: 57000,
      planType: 'amount',
      size: '10',
    })
  })
})

describe('orders on the wire', () => {
  it('covers every ccxt venue', () => {
    const files = [SPOT_VENUES, FUTURES_VENUES]
      .flatMap((dir) => readdirSync(dir))
      .filter((file) => !/-(regions|exchange)\.ts$/.test(file))
      .map((file) => file.replace(/\.ts$/, ''))
    expect(Object.keys(CASES).sort()).toEqual(files.sort())
  })

  for (const [name, one] of Object.entries(CASES)) {
    const { futures = false, paper, sell, bracket, exits } = one
    describe(name, () => {
      it('marks every paper order, or sends none', async () => {
        const venue = await venueConfig(name)
        const orders = {
          ...PLAIN,
          ...EXITS,
          ...(bracket ? { BRACKET } : {}),
          ...(exits ? { WITH_EXITS } : {}),
        }
        for (const [label, order] of Object.entries(orders)) {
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

      it('sends the exits along with a buy, or says it cannot', async () => {
        for (const type of ['limit', 'market'] as const) {
          const { sent, result } = await placeOnWire(
            await venueConfig(name),
            {
              mode: 'live',
              ...WITH_EXITS,
              type,
              ...(type === 'market' ? { price: undefined } : {}),
            },
            { futures },
          )
          const expected = exits?.[type] ?? 'does not take a stop loss'
          if (typeof expected === 'string') {
            expect(sent).toEqual([])
            expect(result.error).toContain(expected)
            continue
          }
          expect(sent).toHaveLength(1)
          expect(sent[0]?.via).toBe('rest')
          expect(sent[0]?.body).toMatchObject(expected)
        }
      })

      if (exits) {
        it('sends one exit without the other', async () => {
          for (const [one, other] of [
            ['stopPrice', '63000'],
            ['targetPrice', '57000'],
          ] as const) {
            const { sent } = await placeOnWire(
              await venueConfig(name),
              {
                mode: 'live',
                ...WITH_EXITS,
                exits: { [one]: WITH_EXITS.exits?.[one] },
              },
              { futures },
            )
            const body = JSON.stringify(sent[0]?.body)
            expect(body).toContain(String(WITH_EXITS.exits?.[one]))
            expect(body).not.toContain(other)
          }
        })
      }

      if (futures) return
      it('sends both exits as one order, or says it cannot', async () => {
        const { sent, result } = await placeOnWire(await venueConfig(name), {
          mode: 'live',
          ...BRACKET,
        })
        if (!bracket) {
          expect(sent).toEqual([])
          expect(result.error).toContain('as one order')
          return
        }
        expect(sent).toHaveLength(1)
        expect(sent[0]?.via).toBe('rest')
        expect(sent[0]?.body).toMatchObject(bracket)
      })
    })
  }

  it('says up front how a venue takes its exits', async () => {
    // Workflows read both from the manifest and shape their exits by it, so
    // that none is refused after the entry has filled.
    const said: Record<string, unknown> = {}
    const found: Record<string, unknown> = {}
    for (const [name, one] of Object.entries(CASES)) {
      const { futures, sell, bracket, exits } = one
      const needsLimit = sell.slMarket === NEEDS_LIMIT
      const along = exits
        ? exits.market === LIMIT_ONLY
          ? 'limit'
          : true
        : undefined
      if (needsLimit || bracket || along)
        found[name] = { needsLimit, brackets: bracket !== undefined, along }
      const dir = futures ? FUTURES_VENUES : SPOT_VENUES
      const module = (await import(join(dir, `${name}.ts`))) as Record<
        string,
        { metadata?: Record<string, unknown> } | undefined
      >
      const manifest = Object.entries(module).find(([key]) =>
        key.endsWith('Manifest'),
      )?.[1]
      expect(manifest).toBeDefined()
      const needs = manifest?.metadata?.['triggerNeedsLimitPrice'] === true
      const brackets = manifest?.metadata?.['brackets'] === true
      const taken = manifest?.metadata?.['exitsOnOrder']
      if (needs || brackets || taken)
        said[name] = { needsLimit: needs, brackets, along: taken }
    }
    expect(said).toEqual(found)
  })

  it('leaves no exit that ends by itself, except on Gate', async () => {
    // ccxt gave every waiting order on Gate one day, and the table above had
    // that day written down as right. So this asks for the field by its kind.
    const ends = (value: unknown, path = ''): Array<string> =>
      value !== null && typeof value === 'object'
        ? Object.entries(value).flatMap(([key, inner]) =>
            ends(inner, path ? `${path}.${key}` : key),
          )
        : /expir|valid|end_?(time|at)|cancel_?after|deadline|gt[dt]/i.test(
              path,
            ) || /^(day|gt[dt])$|good.?til.?(date|time)/i.test(String(value))
          ? [path]
          : []
    const found: Record<string, Array<string>> = {}
    for (const [name, { futures = false }] of Object.entries(CASES)) {
      const venue = await venueConfig(name)
      for (const order of [...Object.values(EXITS), BRACKET]) {
        if (futures && order === BRACKET) continue
        const { sent } = await placeOnWire(
          venue,
          { mode: 'live', ...order },
          { futures },
        )
        const fields = sent.flatMap(({ body }) => ends(body))
        if (fields.length > 0) found[name] = fields
      }
    }
    expect(found).toEqual({ gate: ['trigger.expiration'] })
  })

  it('asks Gate for a shorter wait only when it refuses the long one', async () => {
    const waits = async (refusal: string) => {
      const asked: Array<unknown> = []
      const answer = ({ body }: WireMessage) => {
        const { expiration } = body['trigger'] as { expiration: number }
        asked.push(expiration / 86_400)
        if (expiration > 86_400) throw new Error(refusal)
        return { id: 'waiting' }
      }
      const { result } = await placeOnWire(
        await venueConfig('gate'),
        { mode: 'live', ...EXITS.slLimit },
        { answer },
      )
      return { asked, placed: result.success }
    }
    expect(
      await waits('gate {"message":"trigger.expiration invalid range"}'),
    ).toEqual({ asked: [30, 7, 1], placed: true })
    // Anything else may have reached the book, so it is never sent again.
    expect(await waits('gate request timed out')).toEqual({
      asked: [30],
      placed: false,
    })
  })

  it('waits on the other side for a short', async () => {
    const { sent } = await placeOnWire(await venueConfig('gate'), {
      mode: 'live',
      side: 'buy',
      type: 'limit',
      price: '60000',
      trigger: sl,
    })
    expect(sent[0]?.body).toMatchObject({ trigger: { rule: '>=' } })
  })

  it('buys at market behind a trigger where the size is clear', async () => {
    const buy = async (name: string) => {
      const { sent, result } = await placeOnWire(await venueConfig(name), {
        mode: 'live',
        side: 'buy',
        type: 'market',
        size: '0.01',
        trigger: { triggerPrice: '63000', triggerType: 'sl' },
      })
      return { ...sent[0]?.body, error: result.error }
    }
    expect(await buy('binance')).toMatchObject({ quantity: '0.01' })
    // An amount of money on HTX, at the price it triggers at.
    expect(await buy('htx')).toMatchObject({ orderValue: '630' })
    expect((await buy('gate')).error).toContain('in coins or in money')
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

  it('opens on KuCoin Futures at the margin the account and the ticket say', async () => {
    const venue = await venueConfig('kucoin-futures')
    const open = async (margin: 'isolated' | 'cross', leverage?: number) => {
      const { sent } = await placeOnWire(
        venue,
        { mode: 'live', leverage },
        { futures: true, margin },
      )
      return sent.map(({ path, body }) => [
        path,
        body['marginMode'],
        body['leverage'],
      ])
    }
    // Isolated: the order's own leverage counts. It used to go out at 1x with
    // the choice sent to the cross margin setting instead.
    expect(await open('isolated', 5)).toEqual([
      ['/api/v1/orders', 'ISOLATED', 5],
    ])
    expect(await open('isolated')).toEqual([['/api/v1/orders', 'ISOLATED', 1]])
    // Cross: the leverage is a setting, and an order that does not say cross
    // is refused as a mismatch.
    expect(await open('cross')).toEqual([['/api/v1/orders', 'CROSS', 1]])
    expect((await open('cross', 5))[0]).toEqual([
      '/api/v2/changeCrossUserLeverage',
      undefined,
      '5',
    ])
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
