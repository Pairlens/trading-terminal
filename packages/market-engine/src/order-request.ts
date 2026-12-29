// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Reading an order before it is signed.
 *
 * An order crosses the plugin boundary as plain data, so nothing the compiler
 * knows about the caller is true any more on this side. Connectors used to
 * fill the gaps: no side was a buy, no type was a market order, no mode was
 * the account's own, no unit was coins, and a field the connector did not know
 * was dropped. Each of those turned an order that was wrong into one that
 * went out. A paper order traded live, 1000 DOGE became 1000 contracts, and a
 * stop loss without a readable trigger became a sale at market.
 *
 * So there is one reader and it does not guess. An order says which exchange,
 * which pair, which side, which type, how much, in which unit, and whether it
 * is paper or live. A field this exchange cannot act on is a refusal, because
 * the person who set it expects it to do something. A place that forgets one
 * of these is refused on its first order, which is where a mistake like that
 * should be found.
 *
 * Refusals are results and not throws. `trading:orders` is never retried on
 * another connector, and a throw would bury the sentence.
 */
import type {
  OrderBracket,
  OrderExits,
  OrderParams,
  OrderResult,
  OrderSide,
  OrderTrigger,
  OrderType,
  OrderUnit,
} from './types'

/** What an order may carry beyond the fields every order has. */
export type OrderOption =
  /** Take profit or stop loss, resting at the exchange. */
  | 'trigger'
  /** Both of them as one order, on the same coins. */
  | 'bracket'
  /** A stop loss and a take profit that go along with the order that opens. */
  | 'exits'
  | 'reduceOnly'
  | 'leverage'
  | 'extendedHours'
  | 'slippageBps'
  | 'swap'
  /** Which item, on a market whose units are not interchangeable. */
  | 'tokenId'
  /** A price on a market order: the worst one the caller accepts. */
  | 'marketPrice'

export type OrderShape = {
  side: OrderSide
  type: OrderType
  /** Whether it waits behind a trigger price. */
  trigger: boolean
}

export type OrderRules = {
  /** The exchange as a refusal should name it. */
  venue: string
  /** The id orders for this connector carry in `market`. */
  market: string
  /** The mode of the account that signs. A wallet is always live. */
  account: 'paper' | 'live'
  /** Accounts connected here. With more than one, the order names its own. */
  accounts: number
  /** The units a size may be in, for an order of this shape. */
  units: (order: OrderShape) => ReadonlyArray<OrderUnit>
  /** The options this connector acts on. Anything else is refused. */
  options: ReadonlyArray<OrderOption>
}

/** An order that states everything a connector needs to send it. */
export type StatedOrder = OrderParams & {
  tgtCcy: OrderUnit
  tokenId?: string
} & ({ type: 'limit'; price: string } | { type: 'market'; price?: string })

/** Fields every order may carry, and the ones that only route it. */
const COMMON = new Set([
  'action',
  'market',
  'pair',
  'side',
  'type',
  'size',
  'tgtCcy',
  'price',
  'mode',
  'credentialId',
  'walletId',
  'clientOrderId',
])

const UNIT_WORDS: Record<OrderUnit, string> = {
  base_ccy: 'the asset being traded',
  quote_ccy: 'the currency it is priced in',
  contracts: 'contracts',
}

const NOTHING_SENT = 'Nothing was sent.'

const refuse = (reason: string): { refused: OrderResult } => ({
  refused: { success: false, error: `${reason} ${NOTHING_SENT}` },
})

/** A number written as a number. `Number('')` and `Number(null)` are 0. */
function amountOf(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null
  if (typeof value === 'string' && value.trim() === '') return null
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : null
}

function shown(value: unknown): string {
  return value === undefined ? 'nothing' : `'${String(value)}'`
}

/**
 * The refusal for a paper order on an account that trades real money, or null.
 *
 * Only this direction. A live order on a paper account moves no money.
 */
export function refusePaperOnLive(
  asked: unknown,
  account: 'paper' | 'live',
): OrderResult | null {
  if (asked !== 'paper' || account !== 'live') return null
  return refuse('This is a paper order, but the connected account trades live.')
    .refused
}

/**
 * The order in `raw`, or the reason it cannot be sent as it is.
 *
 * `mode` on the result is the ACCOUNT's, because the endpoint and the key
 * belong together and that is what a connector signs with.
 */
export function readOrder(
  raw: Readonly<Record<string, unknown>>,
  rules: OrderRules,
): { order: StatedOrder } | { refused: OrderResult } {
  const { venue } = rules

  // ── Where it goes ──
  const action = raw['action']
  if (action !== undefined && action !== 'place') {
    return refuse(`${venue} does not know the order action ${shown(action)}.`)
  }
  const market = raw['market']
  if (market !== rules.market) {
    return refuse(
      typeof market === 'string' && market !== ''
        ? `This order is for ${market} and reached ${venue}.`
        : `This order does not say which exchange it is for, and it reached ${venue}.`,
    )
  }
  const mode = raw['mode']
  if (mode !== 'paper' && mode !== 'live') {
    return refuse('This order does not say whether it is paper or live.')
  }
  const refused = refusePaperOnLive(mode, rules.account)
  if (refused) return { refused }
  const credentialId = textOf(raw['credentialId'])
  const walletId = textOf(raw['walletId'])
  if (!credentialId && !walletId && rules.accounts > 1) {
    return refuse(
      `This order does not say which of your ${venue} accounts it is for.`,
    )
  }

  // ── What it is ──
  const pair = textOf(raw['pair'])
  if (!pair) return refuse('This order does not say what to trade.')
  const side = raw['side']
  if (side !== 'buy' && side !== 'sell') {
    return refuse(`An order is a buy or a sell. This one says ${shown(side)}.`)
  }
  const type = raw['type']
  if (type !== 'market' && type !== 'limit') {
    return refuse(
      `${venue} takes market and limit orders. This one says ${shown(type)}.`,
    )
  }

  // ── What it carries that not every exchange can act on ──
  for (const [key, value] of Object.entries(raw)) {
    if (value === undefined || COMMON.has(key)) continue
    // A switch that is off asks for nothing.
    if (value === false) continue
    if (!rules.options.includes(key as OrderOption) || key === 'marketPrice') {
      return refuse(`${venue} cannot act on '${key}', which this order sets.`)
    }
  }
  const trigger = triggerOf(raw['trigger'])
  if (trigger === 'unreadable') {
    return refuse(
      'This order waits for a trigger price, and the trigger cannot be read.',
    )
  }
  const bracket = bracketOf(raw['bracket'])
  if (bracket === 'unreadable') {
    return refuse(
      'This order is a stop loss and a take profit in one, and their prices cannot be read.',
    )
  }
  // The other way up or on a buy it is a different order from the one meant.
  if (bracket && (side !== 'sell' || type !== 'market' || trigger)) {
    return refuse(
      'A stop loss and a take profit in one order only sell, at market, and wait for no other price.',
    )
  }
  const exits = exitsOf(raw['exits'])
  if (exits === 'unreadable') {
    return refuse(
      'This order brings a stop loss or a take profit, and their prices cannot be read.',
    )
  }
  if (exits && (trigger || bracket || raw['reduceOnly'] === true)) {
    return refuse(
      'An order that closes something has no stop loss and no take profit of its own.',
    )
  }
  // The other way up they would close the trade the moment it opens.
  if (exits && !areExitsAround(exits, side, amountOf(raw['price']))) {
    return refuse(
      side === 'buy'
        ? 'A stop loss for a buy is below its price, and a take profit above it.'
        : 'A stop loss for a sell is above its price, and a take profit below it.',
    )
  }
  for (const key of ['reduceOnly', 'extendedHours'] as const) {
    const value = raw[key]
    if (value !== undefined && typeof value !== 'boolean') {
      return refuse(`'${key}' is on or off. This order says ${shown(value)}.`)
    }
  }
  const leverage = raw['leverage']
  if (
    leverage !== undefined &&
    (typeof leverage !== 'number' || !(leverage > 0))
  ) {
    return refuse(`Leverage of ${shown(leverage)} cannot be set.`)
  }
  const slippageBps = raw['slippageBps']
  if (
    slippageBps !== undefined &&
    (typeof slippageBps !== 'number' || !(slippageBps >= 0))
  ) {
    return refuse(`Slippage of ${shown(slippageBps)} cannot be set.`)
  }

  // ── How much, and of what ──
  const size = raw['size']
  if (amountOf(size) === null) {
    return refuse(
      `An order needs a size above zero. This one says ${shown(size)}.`,
    )
  }
  const unit = raw['tgtCcy']
  const units = rules.units({
    side,
    type,
    trigger: trigger !== undefined || bracket !== undefined,
  })
  if (!isUnit(unit)) {
    return refuse(
      `This order does not say what its size of ${String(size)} counts.`,
    )
  }
  if (!units.includes(unit)) {
    return refuse(
      `${venue} takes the size of this order in ${units
        .map((known) => UNIT_WORDS[known])
        .join(' or ')}, and it is in ${UNIT_WORDS[unit]}.`,
    )
  }
  const price = raw['price']
  if (price !== undefined && amountOf(price) === null) {
    return refuse(`A price of ${shown(price)} cannot be sent.`)
  }

  const clientOrderId = textOf(raw['clientOrderId'])
  const tokenId = textOf(raw['tokenId'])
  const terms: Omit<StatedOrder, 'type' | 'price'> = {
    market: rules.market,
    pair,
    side,
    size: String(size),
    tgtCcy: unit,
    mode: rules.account,
    ...(trigger ? { trigger } : {}),
    ...(bracket ? { bracket } : {}),
    ...(exits ? { exits } : {}),
    ...(raw['reduceOnly'] === true ? { reduceOnly: true } : {}),
    ...(raw['extendedHours'] === true ? { extendedHours: true } : {}),
    ...(typeof leverage === 'number' ? { leverage } : {}),
    ...(typeof slippageBps === 'number' ? { slippageBps } : {}),
    ...(raw['swap'] !== undefined
      ? { swap: raw['swap'] as StatedOrder['swap'] }
      : {}),
    ...(walletId ? { walletId } : {}),
    ...(tokenId ? { tokenId } : {}),
    ...(clientOrderId ? { clientOrderId } : {}),
  }
  if (type === 'limit') {
    if (price === undefined) {
      return refuse('A limit order needs a limit price.')
    }
    return { order: { ...terms, type, price: String(price) } }
  }
  if (price === undefined) return { order: { ...terms, type } }
  if (!rules.options.includes('marketPrice')) {
    return refuse(
      'A market order takes no price. Send a limit order, or leave it out.',
    )
  }
  return { order: { ...terms, type, price: String(price) } }
}

function textOf(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined
}

function isUnit(value: unknown): value is OrderUnit {
  return value === 'base_ccy' || value === 'quote_ccy' || value === 'contracts'
}

function triggerOf(value: unknown): OrderTrigger | 'unreadable' | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'object' || value === null) return 'unreadable'
  const { triggerPrice, triggerType } = value as Record<string, unknown>
  if (amountOf(triggerPrice) === null) return 'unreadable'
  if (triggerType !== 'tp' && triggerType !== 'sl') return 'unreadable'
  return { triggerPrice: String(triggerPrice), triggerType }
}

function bracketOf(value: unknown): OrderBracket | 'unreadable' | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'object' || value === null) return 'unreadable'
  const { stopPrice, targetPrice } = value as Record<string, unknown>
  const stop = amountOf(stopPrice)
  const target = amountOf(targetPrice)
  if (stop === null || target === null || stop >= target) return 'unreadable'
  return { stopPrice: String(stopPrice), targetPrice: String(targetPrice) }
}

function exitsOf(value: unknown): OrderExits | 'unreadable' | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'object' || value === null) return 'unreadable'
  const { stopPrice, targetPrice } = value as Record<string, unknown>
  if (stopPrice === undefined && targetPrice === undefined) return 'unreadable'
  if (stopPrice !== undefined && amountOf(stopPrice) === null) {
    return 'unreadable'
  }
  if (targetPrice !== undefined && amountOf(targetPrice) === null) {
    return 'unreadable'
  }
  return {
    ...(stopPrice === undefined ? {} : { stopPrice: String(stopPrice) }),
    ...(targetPrice === undefined ? {} : { targetPrice: String(targetPrice) }),
  }
}

/** Without a price of its own, a market order only knows which one is higher. */
export function areExitsAround(
  { stopPrice, targetPrice }: OrderExits,
  side: OrderSide,
  price: number | null,
): boolean {
  const up = side === 'buy' ? 1 : -1
  const levels = [amountOf(stopPrice), price, amountOf(targetPrice)].filter(
    (level) => level !== null,
  )
  return levels.every((level, i) => i === 0 || (level - levels[i - 1]) * up > 0)
}
