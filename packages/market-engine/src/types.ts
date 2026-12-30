// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { Candle } from '@pairlens/shared/types'

export type { Candle }

export type CandleUpdate = {
  type: 'snapshot' | 'update'
  candles: Array<Candle>
}

/**
 * Whether the venue is currently letting an instrument trade.
 *
 * ABSENCE MEANS UNKNOWN, never "not halted". Only a connector subscribed to a
 * real venue status feed sets this (today that is Alpaca's `statuses` channel);
 * every other connector leaves it undefined. A surface must therefore show
 * nothing rather than infer that a stock is trading normally because no halt
 * message arrived, which would be the one wrong thing to say during a halt.
 *
 * `state` is deliberately coarse and conservative. Venues publish dozens of
 * status codes across two tape conventions, so only the codes that
 * unambiguously mean "stopped" or "trading again" map to 'halted' and 'active';
 * everything else is 'paused' with the venue's own words in `reason`.
 */
export type TradingStatus = {
  state: 'halted' | 'paused' | 'active'
  /** The venue's own reason text ('News Pending'), when it published one. */
  reason: string | null
  /** When the status began, epoch ms; null when the venue published no time. */
  sinceMs: number | null
}

export type TickerSnapshot = {
  last: number
  bid: number
  ask: number
  high24h: number
  low24h: number
  volume24h: number
  change24h: number
  ts: number
  /** Venue trading status, when the connector subscribes one. See above. */
  tradingStatus?: TradingStatus
}

export type TickerUpdate = {
  type: 'ticker'
  ticker: TickerSnapshot
}

export type OrderbookLevel = [price: number, size: number]

export type OrderbookUpdate = {
  type: 'snapshot' | 'update'
  bids: Array<OrderbookLevel>
  asks: Array<OrderbookLevel>
  ts: number
}

/**
 * A single public execution off the venue's trade feed (time and sales).
 *
 * `side` is the AGGRESSOR — the taker who crossed the spread — not the maker
 * whose resting order was hit. Venues disagree about which side they report
 * (Binance sends "was the buyer the maker?", OKX sends the taker directly),
 * so each connector normalizes to this meaning. Getting it backwards silently
 * inverts every buy/sell in the tape, so connectors must not guess: a venue
 * whose semantics aren't established simply doesn't declare the capability.
 *
 * `id` is the venue's own trade id, used to drop duplicates across a
 * reconnect — feeds commonly replay a few executions after a resubscribe.
 */
export type Trade = {
  id: string
  price: number
  size: number
  side: OrderSide
  ts: number
}

export type TradesUpdate = {
  type: 'snapshot' | 'update'
  trades: Array<Trade>
}

export type OrderSide = 'buy' | 'sell'
export type OrderType = 'market' | 'limit'

/**
 * What the number in an order's `size` counts: the asset being traded, the
 * currency it is priced in, or contracts.
 *
 * Contracts are a unit of their own. One futures contract is 0.001 BTC on
 * KuCoin and 1000 DOGE on OKX, so a contract count read as coins, or the other
 * way round, is an order of a different size and not a rounding error.
 */
export type OrderUnit = 'base_ccy' | 'quote_ccy' | 'contracts'

export type OrderTriggerType = 'tp' | 'sl'

/**
 * Exchange-native trigger (algo/stop) order section. When present on
 * OrderParams, the order rests on the exchange and activates when the
 * market crosses triggerPrice — `type: 'market'` executes at market on
 * trigger, `type: 'limit'` places a limit at `price` on trigger. Only
 * connectors advertising `triggerOrders` in their MarketAdapterInfo
 * accept it; others must reject the order.
 */
export type OrderTrigger = {
  triggerPrice: string
  triggerType: OrderTriggerType
}

/**
 * A stop loss and a take profit for the same coins, as one order: when one of
 * them fills, the exchange cancels the other.
 *
 * It sells, `type: 'market'`, with the stop under the market and the target
 * above it. The stop sells at market when its price is reached. The target waits
 * as a limit order, or sells at market too (OKX). Only connectors with `brackets` in their
 * MarketAdapterInfo accept it; others must reject the order. Never together
 * with `trigger`.
 */
export type OrderBracket = {
  stopPrice: string
  targetPrice: string
}

/**
 * A stop loss and a take profit that go along with the order that opens.
 *
 * The exchange keeps them and places them itself once the order has filled,
 * for what was bought, and one of them filling cancels the other. So they hold
 * also when an order rests for a day and nobody is there. One of the two may be
 * missing. Both close at market when their price is reached.
 *
 * Only connectors with `exitsOnOrder` in their MarketAdapterInfo accept it;
 * others must reject the order. Never with `trigger`, `bracket` or
 * `reduceOnly`: those are orders that close.
 */
export type OrderExits = {
  stopPrice?: string
  targetPrice?: string
}

/**
 * Which lane a Solana swap lands through.
 *
 * - `off`: the wallet's RPC, public mempool. Cheapest, and sandwichable.
 * - `reduced`: the Jito block engine, which also forwards to the leader over
 *   the ordinary route. Lands as fast as the public lane and usually private.
 * - `secure`: the Jito block engine as a bundle ONLY. Never touches the public
 *   mempool, so a sandwich cannot see it; the price is that a block without a
 *   Jito leader drops it and the swap has to be sent again.
 */
export type SwapMevProtection = 'off' | 'reduced' | 'secure'

/** Priority-fee percentile a swap builder targets, capped by `maxPriorityFeeLamports`. */
export type SwapPriorityLevel = 'medium' | 'high' | 'veryHigh'

/**
 * How a DEX swap pays to land, and through which lane. Everything here is
 * optional: a connector that gets none of it uses the venue's automatic
 * estimate on the public lane, which is what every swap did before the field
 * existed. A venue that cannot honour a field must ignore it, never fail the
 * swap for it: a bonding-curve buy that dies because the EVM connector has no
 * notion of a validator tip is a worse outcome than one that lands unpriced.
 */
export type SwapExecution = {
  /** Priority-fee percentile. Absent means the venue's own automatic estimate. */
  priorityLevel?: SwapPriorityLevel
  /** Cap on the priority fee in lamports (Solana) when `priorityLevel` is set. */
  maxPriorityFeeLamports?: number
  /**
   * Validator tip in lamports (Jito). Read only when `mev` is not `off`, and
   * then it replaces the priority fee: the Jupiter builder takes one or the
   * other, and a tipped bundle is what pays for its own placement.
   */
  tipLamports?: number
  /** Lane the signed transaction is sent through. Absent means `off`. */
  mev?: SwapMevProtection
}

export type OrderParams = {
  market: string
  pair: string
  side: OrderSide
  type: OrderType
  size: string
  price?: string
  trigger?: OrderTrigger
  bracket?: OrderBracket
  exits?: OrderExits
  mode: 'paper' | 'live'
  /**
   * What `size` counts. Every order that reaches a connector through
   * `readOrder` has it; optional here because the type is older than the rule.
   */
  tgtCcy?: OrderUnit
  slippageBps?: number // slippage tolerance in basis points (DEX swaps)
  walletId?: string // which wallet to use (DEX trading)
  /** Priority fee, validator tip and MEV lane for a DEX market swap. */
  swap?: SwapExecution
  /**
   * Route an equities order into the pre-market / after-hours sessions
   * instead of queueing it for the next regular open.
   *
   * Opt-in per order, never inferred: those sessions are thinner and wider,
   * so a fill there is a decision the trader makes, not one the terminal
   * makes for them. Venues restrict which orders are eligible at all
   * (Alpaca: limit orders only, no stops) and must reject the rest rather
   * than silently dropping the flag.
   */
  extendedHours?: boolean
  /**
   * Perpetual futures: the order may only REDUCE an open position, never open
   * or flip one. The venue rejects it outright if it would increase exposure,
   * which is exactly the guarantee a "close position" control needs — a plain
   * opposite-side order raced against a partial fill can leave the trader short
   * where they meant to be flat.
   *
   * Opt-in per order like `extendedHours`: a venue that cannot express it must
   * reject the order rather than drop the flag and send a plain one.
   */
  reduceOnly?: boolean
  /**
   * Perpetual futures: leverage to apply to this symbol before the order is
   * placed. Not part of the order payload on any venue — it is account state,
   * set per symbol by a separate call, so the connector applies it first and
   * fails the order if it cannot. Absent leaves whatever the account already
   * has; the venue's own maximum is published as `MarketAdapterInfo.maxLeverage`.
   */
  leverage?: number
  // Client-generated idempotency key. The exchange rejects a second order
  // carrying an id it has already seen, so a retried/double-clicked submit
  // cannot execute twice. Generated once per logical order by the caller and
  // mapped to each exchange's own field (OKX clOrdId / Binance
  // newClientOrderId / ByBit orderLinkId).
  clientOrderId?: string
}

/**
 * An order as a caller sends it to `trading:orders`, before any connector has
 * read it.
 *
 * Nothing here is optional that a connector would otherwise have to guess:
 * the account, whether it is paper or live, and what the size counts. A
 * connector refuses an order that leaves one of them out (`readOrder` in
 * `order-request.ts`), so the type says it first.
 */
export type OrderRequest = Omit<OrderParams, 'tgtCcy' | 'walletId'> & {
  tgtCcy: OrderUnit
  /** Which item, on a market whose units are not interchangeable (NFTs). */
  tokenId?: string
} & (
    | { credentialId: string; walletId?: undefined }
    | { walletId: string; credentialId?: undefined }
  )

export type OrderResult = {
  success: boolean
  orderId?: string
  error?: string
  /**
   * Units actually filled, when the connector knows and the number can differ
   * from the size it was handed. An NFT sweep is N sequential fills over a book
   * that can be thinner than the ticket showed, so a caller reporting its own
   * input count would claim items nobody sold. Optional: a venue that fills or
   * rests the whole order leaves it unset.
   */
  filled?: number
  /**
   * The order is placed, and the stop loss or take profit that was to go along
   * with it is not. In the exchange's words. Whoever sent it has to be told.
   */
  without?: string
  /**
   * Nobody could say what became of it, so it may be there all the same. Only
   * with `success: false`, and `error` says it too. Never send it again blindly.
   */
  unsure?: true
  /**
   * On paper, at an exchange that has no practice site: it read the order and
   * would take it. That is all it does. No order is there, and none will be.
   */
  onlyLookedAt?: true
}

export type InstrumentFilter = {
  assetClass?: string
  category?: string
  q?: string
}

// Instrument identity is owned by the shared contract (a discriminated
// union across asset classes). Re-exported here so connector code keeps a
// single import path; the loose local shape this replaced let DEX
// connectors emit rows with no identity — exactly the drift the union kills.
export type { Instrument } from '@pairlens/shared/instrument-types'

export type CandleCallback = (update: CandleUpdate) => void
export type TickerCallback = (update: TickerUpdate) => void
export type OrderbookCallback = (update: OrderbookUpdate) => void
export type TradesCallback = (update: TradesUpdate) => void

// ── Normalized trading types ─────────────────────────────────────────
// Exchange-agnostic types emitted by all connectors via trading:orders
// and trading:balances capabilities. Each connector encapsulates its own
// exchange-specific field mapping and emits these clean types.

/** Normalized order update — emitted by all connectors. */
export type NormalizedOrderUpdate = {
  orderId: string
  pair: string
  side: OrderSide
  type: OrderType
  size: string
  price: string
  fillSize: string
  avgPrice: string
  status: 'live' | 'partially_filled' | 'filled' | 'cancelled'
  fee: string
  feeCcy: string
  ts: number
  createdAt: number
  /**
   * Set for resting trigger (TP/SL) orders. Many venues keep these in a
   * separate algo-order id space — cancellation must be routed to the
   * venue's trigger-order endpoint, not the regular one.
   */
  triggerOrder?: boolean
  /** Trigger price of a trigger order (display; price may be empty for
   * market-execution triggers). */
  triggerPrice?: string
  /**
   * A take profit that waits as a limit order and is one half of a pair with
   * a stop loss (Binance): cancelling it cancels the stop loss too.
   */
  pairedWithStop?: boolean
}

/**
 * How the order updates of an account are doing. A connector says it on the
 * same `trading:orders` subscription, between the orders, so that whoever
 * listens knows when silence stops meaning "nothing happened". One that never
 * says anything is taken to be up.
 */
export type OrderFeedState = {
  type: 'feed'
  /**
   * `down`: refused or cut off, and the connector keeps trying. `up`: back
   * again. `none`: this venue sends no updates, its orders have to be asked for.
   */
  state: 'up' | 'down' | 'none'
  /** From this moment on (ms) an update may have gone by unheard. */
  since: number
}

/**
 * An open perpetual-futures position, as `trading:positions` reports it.
 *
 * Numbers rather than strings, unlike `NormalizedOrderUpdate`: every field here
 * is arithmetic input (notional, PnL, a liquidation distance) rather than a
 * value the terminal echoes back to the venue at the venue's own precision, and
 * the round-trip risk a string contract exists to avoid does not apply to a
 * read-only snapshot.
 *
 * `pair` is the connector's own pair key, three segments on a perp
 * (`BTC-USDT-USDT`). That is load-bearing: the position ledger is keyed by pair
 * alone, so a two-segment perp key would let a perp fill overwrite the spot
 * `BTC-USDT` slot.
 *
 * `contracts` is a CONTRACT COUNT and is always positive — the direction lives
 * in `side`. Multiply by `contractSize` for the base-asset equivalent; the two
 * are not the same number on any venue whose contract is not one unit of base
 * (KuCoin's XBTUSDTM is 0.001 BTC).
 */
export type NormalizedPosition = {
  pair: string
  side: 'long' | 'short'
  contracts: number
  contractSize?: number
  entryPrice?: number
  markPrice?: number
  liquidationPrice?: number
  leverage?: number
  unrealizedPnl?: number
  notionalUsd?: number
  marginMode?: 'cross' | 'isolated'
  timestamp?: number
  /**
   * Unrealised PnL accrued SINCE THE PREVIOUS CLOSE, in the quote currency,
   * with `changeToday` the same move as a fraction of that close (0.0212 =
   * +2.12%). Brokers report both on a cash equity position and they are the
   * two numbers a stock holder reads first; a perp venue reports neither,
   * which is why they are optional rather than derived.
   */
  intradayPnl?: number
  changeToday?: number
  /**
   * The margin side of a derivatives position, in the settle currency, as the
   * venue reports it. Optional because a spot or equity position has no such
   * thing and because the perp venues disagree about which of them they fill
   * in: KuCoin reports every one, Binance leaves `maintenanceMargin` out of its
   * cross-margin rows, and a computed stand-in would be a different number
   * wearing the venue's authority.
   *
   * - `collateral` — margin currently backing the position.
   * - `initialMargin` / `maintenanceMargin` — what opening it cost, and the
   *   floor below which it is liquidated.
   * - `marginRatio` — the venue's own health figure, as a fraction where 1 is
   *   liquidation. Read in preference to `maintenanceMargin / collateral`,
   *   because the venue applies its own tier table and we cannot.
   */
  collateral?: number
  initialMargin?: number
  maintenanceMargin?: number
  marginRatio?: number
}

/** Normalized balance record — emitted by all connectors. */
export type NormalizedBalance = {
  currency: string
  available: string
  frozen: string
  total: string
  /**
   * Set by a futures venue when this is the exchange's spot balance read
   * again: one account serves both, so it is the same money and not more of it.
   */
  sameAsSpot?: boolean
  /**
   * Contracts settled in this currency are paid in this one, because the
   * account chose so: at OKX in Europe, USDC for what counts in USD.
   */
  settles?: string
}

/**
 * One leg of an aggregator's split, as the aggregator names it.
 *
 * `share` is the fraction of the INPUT the leg takes, 0..1 — not the output.
 * A router splits the amount it is given; the outputs then differ per venue,
 * which is the whole reason a split beats a single pool, so sharing by output
 * would hide the effect it is meant to show.
 */
export type SwapRouteLeg = {
  /** Pool or DEX the leg routes through (`Uniswap V3`, `Orca`, …). */
  venue: string
  share: number
  /** Output of this leg in output-token units, when the aggregator states it. */
  amountOut: number | null
}

/**
 * A read-only swap preview from a DEX aggregator: what the router WOULD do.
 *
 * Produced by `trading:orders` with `action: 'quote'` on the DEX connectors.
 * Nothing on this path signs, approves, or sends anything — it is the same
 * quote endpoint the order path calls first, stopped one step short, so the
 * route pane and the price-impact tiers show the split the user is about to
 * accept rather than a model of it.
 *
 * Amounts are human units (already scaled by token decimals) because every
 * consumer is a display or an arithmetic comparison, never a value echoed
 * back to a chain.
 */
export type SwapRouteQuote = {
  market: string
  pair: string
  side: 'buy' | 'sell'
  amountIn: number
  amountOut: number
  inputSymbol: string
  outputSymbol: string
  /** Input/output notionals where the aggregator prices both legs in USD. */
  amountInUsd: number | null
  amountOutUsd: number | null
  /**
   * Price impact as a fraction (0.0046 = 0.46%), or null when neither the
   * aggregator states one nor the two USD legs are both priced. Never
   * synthesized from pool reserves: an aggregator route crosses pools this
   * process cannot see.
   */
  priceImpact: number | null
  /** Output per unit of input, for comparing a quote against the mid. */
  executionPrice: number | null
  /** Estimated network fee in USD, where the aggregator estimates one. */
  gasUsd: number | null
  legs: Array<SwapRouteLeg>
  /** The aggregator that produced it (`kyberswap`, `jupiter`). */
  source: string
  ts: number
}
