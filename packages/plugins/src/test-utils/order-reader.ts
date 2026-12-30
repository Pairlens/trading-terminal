// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Reads a request the way the exchange that receives it would.
 *
 * `order-wire.ts` hands back what a connector sent. This turns it into one
 * shape for every venue: paper or live, buy or sell, how much and of what. So
 * a test can compare what arrived with what a person asked for, without
 * knowing how the venue spells it.
 *
 * One entry per venue, written from the venue's own documentation. A field a
 * reader does not know throws: an order nobody can read is a failed test.
 */
import type { WireMessage } from './order-wire'

export type ArrivedOrder = {
  paper: boolean
  side: 'buy' | 'sell'
  /** How it fills once it is live. */
  type: 'market' | 'limit'
  size: number
  /** What the venue takes `size` for. */
  counts: 'coins' | 'money' | 'contracts'
  /** The worst price of a limit order. */
  price?: number
  /** It waits at the venue until the market gets here. */
  waitsFor?: number
  /** A take profit in the same order, whose stop loss is `waitsFor`. */
  target?: number
  /** What it places once it has filled, both at market. */
  exits?: { stop?: number; target?: number }
  reduceOnly?: true
  leverage?: number
}

type Fields = Record<string, any>
type Reader = {
  /** What makes a message a paper one there. Null where there is no paper. */
  paper: ((message: WireMessage) => boolean) | null
  read: (order: Fields) => Omit<ArrivedOrder, 'paper'>
}

const host =
  (...names: Array<string>) =>
  (m: WireMessage) =>
    names.includes(m.host)
const header = (name: string) => (m: WireMessage) => m.headers[name] === '1'

function sideOf(value: unknown): 'buy' | 'sell' {
  const side = String(value).toLowerCase()
  if (side === 'buy' || side === 'bid') return 'buy'
  if (side === 'sell' || side === 'ask') return 'sell'
  throw new Error(`no side in '${String(value)}'`)
}

/** What a venue's order type means, or a failed test. */
function typeOf<T>(value: unknown, known: Record<string, T>): T {
  const found = known[String(value)]
  if (found === undefined) throw new Error(`unknown type '${String(value)}'`)
  return found
}

/** The optional half of an order, without the fields the message lacks. */
function terms({
  price,
  waitsFor,
  target,
  exits,
  reduceOnly,
  leverage,
}: {
  price?: unknown
  waitsFor?: unknown
  target?: unknown
  exits?: { stop: unknown; target: unknown }
  reduceOnly?: unknown
  leverage?: unknown
}): Omit<ArrivedOrder, 'paper' | 'side' | 'type' | 'size' | 'counts'> {
  return {
    ...(price === undefined ? {} : { price: Number(price) }),
    ...(waitsFor === undefined ? {} : { waitsFor: Number(waitsFor) }),
    ...(target === undefined ? {} : { target: Number(target) }),
    ...(exits === undefined ||
    (exits.stop === undefined && exits.target === undefined)
      ? {}
      : {
          exits: {
            ...(exits.stop === undefined ? {} : { stop: Number(exits.stop) }),
            ...(exits.target === undefined
              ? {}
              : { target: Number(exits.target) }),
          },
        }),
    ...(String(reduceOnly) === 'true' ? { reduceOnly: true } : {}),
    ...(leverage === undefined ? {} : { leverage: Number(leverage) }),
  }
}

/** The one field of several that carries the size, and what it counts. */
function sizeOf(
  order: Fields,
  fields: Record<string, ArrivedOrder['counts']>,
): Pick<ArrivedOrder, 'size' | 'counts'> {
  const present = Object.keys(fields).filter((key) => order[key] !== undefined)
  if (present.length !== 1) throw new Error(`size in ${present.length} fields`)
  const key = present[0]
  return { size: Number(order[key]), counts: fields[key] }
}

const M = 'market' as const
const L = 'limit' as const

const KRAKEN_TYPES = {
  market: M,
  limit: L,
  'stop-loss': M,
  'stop-loss-limit': L,
  'take-profit': M,
  'take-profit-limit': L,
}

/** OKX counts by `tgtCcy` on a spot market order, and coins otherwise. */
const okx = (counts: 'coins' | 'contracts'): Reader => ({
  paper: header('x-simulated-trading'),
  read: (o) => {
    // Of a pair the first price that comes ends the other.
    const isPair = o['ordType'] === 'oco'
    const exit = isPair || o['ordType'] === 'conditional'
    const waitsFor = o['slTriggerPx'] ?? o['tpTriggerPx']
    const execution = o['slOrdPx'] ?? o['tpOrdPx']
    const [along, ...more] = (o['attachAlgoOrds'] ?? []) as Array<Fields>
    if (more.length > 0) throw new Error('exits in several pieces')
    for (const at of [along?.['slOrdPx'], along?.['tpOrdPx']]) {
      if (at !== undefined && at !== '-1') throw new Error('an exit at a limit')
    }
    const type = exit
      ? execution === '-1'
        ? M
        : L
      : typeOf(o['ordType'], { market: M, limit: L })
    return {
      side: sideOf(o['side']),
      type,
      size: Number(o['sz']),
      counts:
        counts === 'coins' &&
        type === M &&
        // Unsaid, a market buy is money.
        (o['tgtCcy'] ?? (o['side'] === 'buy' ? 'quote_ccy' : '')) ===
          'quote_ccy'
          ? 'money'
          : counts,
      ...terms({
        price: type === L ? (o['px'] ?? execution) : undefined,
        waitsFor,
        target: isPair ? o['tpTriggerPx'] : undefined,
        exits: along && {
          stop: along['slTriggerPx'],
          target: along['tpTriggerPx'],
        },
        reduceOnly: o['reduceOnly'],
      }),
    }
  },
})

const bybit = (category: 'spot' | 'linear'): Reader => ({
  paper: host('api-testnet.bybit.com'),
  read: (o) => {
    if (o['category'] !== category) throw new Error(`for ${o['category']}`)
    const type = typeOf(o['orderType'], { Market: M, Limit: L })
    const side = sideOf(o['side'])
    // Unsaid, the size of a spot market buy is money and of a sell is coins.
    const unit = o['marketUnit'] ?? (side === 'buy' ? 'quoteCoin' : 'baseCoin')
    const exits = { stop: o['stopLoss'], target: o['takeProfit'] }
    const brings = exits.stop !== undefined || exits.target !== undefined
    // Spot refuses them on a market order. On a perp they are for the whole
    // position unless it says otherwise.
    if (brings && category === 'spot' && type === M) {
      throw new Error('exits on a market order')
    }
    if (brings && category === 'linear' && o['tpslMode'] !== 'Partial') {
      throw new Error('exits for the whole position')
    }
    return {
      side,
      type,
      size: Number(o['qty']),
      counts:
        category === 'linear'
          ? 'contracts'
          : type === M && unit === 'quoteCoin'
            ? 'money'
            : 'coins',
      ...terms({
        price: type === L ? o['price'] : undefined,
        waitsFor: o['triggerPrice'],
        exits,
        // Spot has nothing to reduce and does not read it.
        reduceOnly: category === 'linear' ? o['reduceOnly'] : undefined,
      }),
    }
  },
})

/** Binance's own format, which MEXC copied. */
const binanceSpot = (paper: Reader['paper']): Reader => ({
  paper,
  read: (o) => ({
    side: sideOf(o['side']),
    type: typeOf(o['type'], {
      MARKET: M,
      LIMIT: L,
      STOP_LOSS: M,
      STOP_LOSS_LIMIT: L,
      TAKE_PROFIT: M,
      TAKE_PROFIT_LIMIT: L,
    }),
    ...sizeOf(o, { quantity: 'coins', quoteOrderQty: 'money' }),
    ...terms({ price: o['price'], waitsFor: o['stopPrice'] }),
  }),
})

/** Binance's pair: what fills above the market, and what fills under it. */
const binancePair = (o: Fields): ReturnType<Reader['read']> => {
  if (sideOf(o['side']) !== 'sell') throw new Error('a pair that buys')
  typeOf(o['aboveType'], { LIMIT_MAKER: L })
  return {
    side: 'sell',
    type: typeOf(o['belowType'], { STOP_LOSS: M, STOP_LOSS_LIMIT: L }),
    ...sizeOf(o, { quantity: 'coins' }),
    ...terms({
      price: o['belowPrice'],
      waitsFor: o['belowStopPrice'],
      target: o['abovePrice'],
    }),
  }
}

const kucoin = (futures: boolean): Reader => ({
  // The one ccxt does for coins, and ours for futures as well.
  paper: (m) => m.path.endsWith('/orders/test'),
  read: (o) => ({
    side: sideOf(o['side']),
    type: typeOf(o['type'], { market: M, limit: L }),
    ...sizeOf(o, {
      size: futures ? 'contracts' : 'coins',
      funds: 'money',
    }),
    ...terms({
      price: o['price'],
      waitsFor: o['stopPrice'],
      reduceOnly: o['reduceOnly'],
      leverage: futures ? o['leverage'] : undefined,
    }),
  }),
})

// Its demo account, and the test network that ccxt's connector goes to.
const BINANCE = binanceSpot(
  host('demo-api.binance.com', 'testnet.binance.vision'),
)

const MEXC = binanceSpot((m) => m.path.endsWith('/order/test'))

const READERS: Record<string, Reader> = {
  binance: {
    ...BINANCE,
    read: (o) => ('aboveType' in o ? binancePair(o) : BINANCE.read(o)),
  },
  mexc: {
    ...MEXC,
    // So many coins at market are a limit order that waits for nobody.
    read: ({ price, ...o }) =>
      o['type'] === 'IMMEDIATE_OR_CANCEL'
        ? MEXC.read({ ...o, type: 'MARKET' })
        : MEXC.read({ ...o, price }),
  },
  okx: okx('coins'),
  'okx-futures': okx('contracts'),
  bybit: bybit('spot'),
  'bybit-futures': bybit('linear'),
  kucoin: kucoin(false),
  'kucoin-futures': kucoin(true),
  gate: {
    paper: host('api-testnet.gateapi.io', 'ws-testnet.gate.com'),
    read: (o) => {
      // A waiting order wraps the one it will place.
      const put: Fields = o['put'] ?? o
      const said = typeOf(put['type'], { market: M, limit: L })
      // So many coins at market are a limit order that waits for nobody.
      const type = put['time_in_force'] === 'ioc' ? M : said
      const side = sideOf(put['side'])
      return {
        side,
        type,
        size: Number(put['amount']),
        counts: said === M && side === 'buy' ? 'money' : 'coins',
        ...terms({
          // Required on a waiting order at market, and read on none.
          price: type === L ? put['price'] : undefined,
          waitsFor: o['trigger']?.price,
        }),
      }
    },
  },
  kraken: {
    paper: (m) => m.body['validate'] === 'true',
    read: (o) => {
      const waits = !['market', 'limit'].includes(o['ordertype'])
      return {
        side: sideOf(o['type']),
        type: typeOf(o['ordertype'], KRAKEN_TYPES),
        size: Number(o['volume']),
        counts: String(o['oflags']).includes('viqc') ? 'money' : 'coins',
        ...terms({
          price: waits ? o['price2'] : o['price'],
          waitsFor: waits ? o['price'] : undefined,
        }),
      }
    },
  },
  bitvavo: {
    paper: null,
    read: (o) => ({
      side: sideOf(o['side']),
      type: typeOf(o['orderType'], {
        market: M,
        limit: L,
        stopLoss: M,
        stopLossLimit: L,
        takeProfit: M,
        takeProfitLimit: L,
      }),
      ...sizeOf(o, { amount: 'coins', amountQuote: 'money' }),
      ...terms({ price: o['price'], waitsFor: o['triggerAmount'] }),
    }),
  },
  cryptocom: {
    paper: host('uat-api.3ona.co', 'uat-stream.3ona.co'),
    read: (o) => ({
      side: sideOf(o['side']),
      type: typeOf(o['type'], {
        MARKET: M,
        LIMIT: L,
        STOP_LOSS: M,
        STOP_LIMIT: L,
        TAKE_PROFIT: M,
        TAKE_PROFIT_LIMIT: L,
      }),
      ...sizeOf(o, { quantity: 'coins', notional: 'money' }),
      ...terms({ price: o['price'], waitsFor: o['ref_price'] }),
    }),
  },
  coinbase: {
    paper: (m) => m.path.endsWith('/orders/preview'),
    read: (o) => {
      const [[kind, order]] = Object.entries<Fields>(o['order_configuration'])
      return {
        side: sideOf(o['side']),
        type: typeOf(kind, {
          market_market_ioc: M,
          limit_limit_gtc: L,
          stop_limit_stop_limit_gtc: L,
          // Its stop sells with a limit of Coinbase's own, 5% further down.
          trigger_bracket_gtc: M,
        }),
        ...sizeOf(order, { base_size: 'coins', quote_size: 'money' }),
        ...(kind === 'trigger_bracket_gtc'
          ? terms({
              waitsFor: order['stop_trigger_price'],
              target: order['limit_price'],
            })
          : terms({
              price: order['limit_price'],
              waitsFor: order['stop_price'],
            })),
      }
    },
  },
  bitget: {
    paper: header('paptrading'),
    read: (o) => {
      const side = sideOf(o['side'])
      const waitsFor = o['stopLoss'] ?? o['takeProfit']
      if (waitsFor !== undefined) {
        // Unsaid, it is for the whole position. Its size is always coins.
        if (o['tpslMode'] !== 'partial') throw new Error('whole position')
        return {
          side,
          type: typeOf(o['slOrderType'] ?? o['tpOrderType'], {
            market: M,
            limit: L,
          }),
          size: Number(o['qty']),
          counts: 'coins',
          ...terms({ price: o['slLimitPrice'] ?? o['tpLimitPrice'], waitsFor }),
        }
      }
      // A classic account writes some of it with other words.
      const said = typeOf(o['orderType'], { market: M, limit: L })
      const waits = o['triggerPrice'] !== undefined
      if (waits && o['planType'] !== 'amount') throw new Error('sized in money')
      // So many coins at market are a limit order that waits for nobody.
      const isNow = (o['force'] ?? o['timeInForce']) === 'ioc'
      return {
        side,
        type: isNow ? M : said,
        ...sizeOf(o, {
          size: 'coins',
          qty: 'coins',
        }),
        ...(said === M && side === 'buy' && !waits ? { counts: 'money' } : {}),
        ...terms({
          price: isNow ? undefined : waits ? o['executePrice'] : o['price'],
          waitsFor: o['triggerPrice'],
        }),
      }
    },
  },
  htx: {
    paper: host('testnet-api.htx.com'),
    read: (o) => {
      // Its practice accounts are of another generation, with other words.
      if (o['instId'] !== undefined) {
        const waitsFor = o['slTrigPx'] ?? o['tpTrigPx']
        const price = waitsFor ? (o['slOrdPx'] ?? o['tpOrdPx']) : o['px']
        const isLimit = price !== undefined && price !== '-1'
        const said = waitsFor ? 'conditional' : isLimit ? 'limit' : 'market'
        if ((o['algoOrdType'] ?? o['ordType']) !== said) {
          throw new Error(`not ${said}`)
        }
        return {
          side: sideOf(o['side']),
          type: isLimit ? L : M,
          size: Number(o['sz']),
          // Unsaid it is coins for a limit, and one at market has to say it.
          counts: isLimit
            ? 'coins'
            : typeOf(o['tgtCcy'], { quote_ccy: 'money', base_ccy: 'coins' }),
          ...terms({ price: isLimit ? price : undefined, waitsFor }),
        }
      }
      // An order that waits for a price has an address and words of its own.
      if (o['orderType'] !== undefined) {
        // So many coins at market are a limit order that waits for nobody.
        const isNow = o['orderType'] === 'limit' && o['timeInForce'] === 'ioc'
        return {
          side: sideOf(o['orderSide']),
          type: isNow ? M : typeOf(o['orderType'], { market: M, limit: L }),
          ...sizeOf(o, { orderSize: 'coins', orderValue: 'money' }),
          ...terms({
            price: isNow ? undefined : o['orderPrice'],
            waitsFor: o['stopPrice'],
          }),
        }
      }
      const [side, ...kind] = String(o['type']).split('-')
      const how = kind.join('-')
      const type = typeOf(how, {
        market: M,
        ioc: M,
        limit: L,
        'stop-limit': L,
      })
      return {
        side: sideOf(side),
        type,
        size: Number(o['amount']),
        counts: how === 'market' && side === 'buy' ? 'money' : 'coins',
        ...terms({
          price: how === 'ioc' ? undefined : o['price'],
          waitsFor: o['stop-price'],
        }),
      }
    },
  },
  bitfinex: {
    // The same address, and pairs of its own.
    paper: (m) => String(orderFields(m)['symbol']).startsWith('tTEST'),
    read: (o) => {
      const amount = Number(o['amount'])
      const waits = String(o['type']).startsWith('EXCHANGE STOP')
      const stopLimit = o['type'] === 'EXCHANGE STOP LIMIT'
      return {
        // It has no side: a sale is a negative amount.
        side: amount > 0 ? 'buy' : 'sell',
        type: typeOf(o['type'], {
          'EXCHANGE MARKET': M,
          'EXCHANGE LIMIT': L,
          'EXCHANGE STOP': M,
          'EXCHANGE STOP LIMIT': L,
        }),
        size: Math.abs(amount),
        counts: 'coins',
        ...terms({
          price: stopLimit
            ? o['price_aux_limit']
            : waits
              ? undefined
              : o['price'],
          waitsFor: waits ? o['price'] : undefined,
        }),
      }
    },
  },
  upbit: {
    paper: (m) => m.path.endsWith('/orders/test'),
    read: (o) => {
      // A market buy is the type `price`, and that price is what it spends.
      const spends = o['ord_type'] === 'price'
      // So many coins at market are a limit order that waits for nobody.
      const isNow = o['time_in_force'] === 'ioc'
      const said = typeOf(o['ord_type'], { price: M, market: M, limit: L })
      return {
        side: sideOf(o['side']),
        type: isNow ? M : said,
        size: Number(spends ? o['price'] : o['volume']),
        counts: spends ? 'money' : 'coins',
        ...terms({ price: spends || isNow ? undefined : o['price'] }),
      }
    },
  },
  'binance-futures': {
    paper: host('demo-fapi.binance.com'),
    read: (o) => ({
      side: sideOf(o['side']),
      type: typeOf(o['type'], {
        MARKET: M,
        LIMIT: L,
        STOP_MARKET: M,
        STOP: L,
        TAKE_PROFIT_MARKET: M,
        TAKE_PROFIT: L,
      }),
      size: Number(o['quantity']),
      counts: 'contracts',
      ...terms({
        price: o['price'],
        waitsFor: o['triggerPrice'] ?? o['stopPrice'],
        reduceOnly: o['reduceOnly'],
      }),
    }),
  },
  'kraken-futures': {
    // It counts as a field of the order, and not one beside it.
    paper: (m) => orderFields(m)['validate'] === true,
    read: (o) => ({
      side: sideOf(o['side']),
      type: typeOf(o['order_type'], KRAKEN_TYPES),
      size: Number(o['order_qty']),
      counts: 'contracts',
      ...terms({
        price: o['limit_price'],
        waitsFor: o['triggers']?.price,
        reduceOnly: o['reduce_only'],
      }),
    }),
  },
  hyperliquid: {
    paper: host('api.hyperliquid-testnet.xyz'),
    read: ({ action }) => {
      const { type, orders, grouping, ...more } = action as Fields
      if (type !== 'order') throw new Error(`no order but '${type}'`)
      // Such as `builder`, which would earn somebody else a fee.
      if (Object.keys(more).length > 0) {
        throw new Error(`an order with ${Object.keys(more).join(', ')}`)
      }
      const [order, ...along] = orders as Array<Fields>
      const { trigger, limit } = order['t'] as Fields
      const isMarket = trigger ? trigger.isMarket : limit.tif === 'Ioc'
      const exits: { stop?: unknown; target?: unknown } = {}
      for (const exit of along) {
        const { isMarket: atMarket, triggerPx, tpsl } = exit['t'].trigger
        const closes =
          exit['r'] === true &&
          exit['b'] !== order['b'] &&
          exit['s'] === order['s'] &&
          atMarket
        if (!closes || grouping !== 'normalTpsl') {
          throw new Error('an exit that does not close what the order opens')
        }
        exits[tpsl === 'sl' ? 'stop' : 'target'] = triggerPx
      }
      return {
        side: order['b'] ? 'buy' : 'sell',
        type: isMarket ? M : L,
        size: Number(order['s']),
        counts: 'contracts',
        ...terms({
          // On a market order it is the worst one, and not somebody's.
          price: isMarket ? undefined : order['p'],
          waitsFor: trigger?.triggerPx,
          exits:
            along.length > 0
              ? { stop: exits.stop, target: exits.target }
              : undefined,
          reduceOnly: order['r'],
        }),
      }
    },
  },
  alpaca: {
    paper: host('paper-api.alpaca.markets'),
    read: (o) => ({
      side: sideOf(o['side']),
      type: typeOf(o['type'], { market: M, limit: L, stop: M, stop_limit: L }),
      ...sizeOf(o, { qty: 'coins', notional: 'money' }),
      ...terms({ price: o['limit_price'], waitsFor: o['stop_price'] }),
    }),
  },
}

export const READABLE_VENUES = Object.keys(READERS)

/** What makes a message a paper one at a venue, or null where nothing does. */
export function paperMarkOf(market: string): Reader['paper'] {
  return READERS[market].paper
}

/** Where the order sits inside a frame on the venues that place by socket. */
export function orderFields({ body }: WireMessage): Fields {
  const payload = body['payload'] as { req_param?: object } | undefined
  return payload?.req_param ?? body['params'] ?? body
}

export function readArrived(
  market: string,
  message: WireMessage,
): ArrivedOrder {
  const reader = READERS[market]
  if (!reader) throw new Error(`nobody can read an order for '${market}'`)
  return {
    paper: reader.paper?.(message) ?? false,
    ...reader.read(orderFields(message)),
  }
}

/**
 * The leverage a message sets on the account, for the venues that take it in a
 * call of its own before the order.
 */
export function readLeverage(message: WireMessage): number | undefined {
  const action = message.body['action'] as Fields | undefined
  if (action?.['type'] === 'updateLeverage') return action['leverage']
  const params = message.body['params'] as Fields | undefined
  if (params?.['leverage_mode']) return params['leverage_mode'].max_leverage
  if (!/leverage/i.test(message.path)) return undefined
  const { body } = message
  const said = ['leverage', 'buyLeverage', 'lever', 'maxLeverage'].filter(
    (name) => body[name] !== undefined,
  )
  if (said.length !== 1) throw new Error(`leverage in ${said.join(', ')}`)
  return Number(body[said[0]])
}
