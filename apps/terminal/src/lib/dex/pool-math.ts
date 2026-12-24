// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The arithmetic the on-chain panes share, kept away from the components so
 * the numbers can be tested rather than eyeballed.
 *
 * One rule runs through all of it: a missing input produces null, never a
 * zero. On a pool pane the two read completely differently — "$0 locked" is a
 * pool nobody should touch, "not published" is a pane that has to say so.
 */

/**
 * Below a dollar of reserves the provider's figure is dust or a placeholder
 * (pump.fun pools report fractions of a cent against millions in volume), and
 * a ratio built on it is a trillion-x lie that sorts to the top of the board.
 */
export const MIN_RANKABLE_RESERVE_USD = 1

/**
 * A reserve figure a pane may print as money. Anything under a cent would
 * render as "$0", which reads as "empty pool" when the truth is "the provider
 * published dust"; those collapse to null so the cell shows a dash.
 */
export function measurableReserveUsd(reserveUsd: number | null): number | null {
  if (reserveUsd === null || reserveUsd < 0.01) return null
  return reserveUsd
}

/**
 * Turnover: how many times a pool's own liquidity traded through it in a day.
 *
 * The ranking number for the pool map, and the one that separates a deep pool
 * nobody uses from a shallow one doing real volume. Null when either side is
 * missing or liquidity is below the rankable floor, because dividing by an
 * empty (or dust-valued) pool produces a number that sorts to the top of the
 * board while meaning nothing.
 */
export function volumeToTvl(
  volume24hUsd: number | null,
  reserveUsd: number | null,
): number | null {
  if (volume24hUsd === null || reserveUsd === null) return null
  if (reserveUsd < MIN_RANKABLE_RESERVE_USD) return null
  const ratio = volume24hUsd / reserveUsd
  return Number.isFinite(ratio) ? ratio : null
}

/**
 * The map's liquidity bar. Locked reserves are the one figure a wash bot
 * cannot fake cheaply, so the tile SET is chosen by them; the sizing metric
 * only ranks pools that already cleared the bar.
 */
export const MIN_MAPPABLE_RESERVE_USD = 10_000

/**
 * The map's wash ceiling, in daily turns of the pool's own liquidity.
 *
 * Calibrated at 50 to begin with, on the assumption that a pool turning over
 * more than fifty times a day had to be a bot painting volume. That holds for
 * a constant-product pool and is simply wrong for a concentrated one, where
 * `reserve_in_usd` is the value sitting in the active range rather than the
 * whole book — a tight range around a stable price services enormous volume on
 * very little capital, which is the entire point of the design.
 *
 * Measured against a live volume ranking rather than argued: Ethereum's top
 * twenty pools all sit under 6 turns and are unaffected by any ceiling in this
 * range. Solana's are not — Orca's own SOL/USDC runs 63, and the tokenized
 * equity pools that carry most of the chain's volume (NVDA, TSLA, HOOD against
 * SOL) run 150 to 370 on real, deep, actively rebalanced ranges. At 50 the
 * busiest chain on the board drew exactly one tile, which is not a quality bar
 * doing its job, it is a quality bar answering a different question than the
 * one the map asks.
 *
 * So the ceiling is where the impossible starts rather than where the unusual
 * does. What it still catches is the shape it was built for: a listing whose
 * volume implies thousands of turns against a reserve barely over the floor.
 * Everything it excludes remains one click away in the full listing.
 */
export const MAX_MAPPABLE_TURNOVER = 500

/**
 * Whether a pool earns a place on the map.
 *
 * The pool map's quality bar, and the auto-select's too. Sizing a treemap over
 * a listing straight from the provider put a six-figure-liquidity pool with a
 * wash-traded volume figure on the largest tile, above pools a thousand times
 * its size, because nothing upstream distinguishes a market from a deployment
 * with a bot pointed at it. Two rules, both about what cannot be faked: the
 * pool must hold real published liquidity, and its claimed volume must be in
 * sane proportion to it. A pool that never published a reserve fails both,
 * since without one there is no way to tell which kind it is. Everything the
 * bar excludes is still in the full listing behind the footer strip.
 */
export function isRankablePool(pool: {
  reserveUsd: number | null
  volume24hUsd: number | null
}): boolean {
  if (pool.reserveUsd === null || pool.reserveUsd < MIN_MAPPABLE_RESERVE_USD) {
    return false
  }
  const turnover = volumeToTvl(pool.volume24hUsd, pool.reserveUsd)
  return turnover === null || turnover <= MAX_MAPPABLE_TURNOVER
}

/** The metrics a pool tile can be sized by. */
export type PoolTileMode = 'volume' | 'liquidity' | 'trades' | 'turnover'

/**
 * Tile area for a pool under the active mode.
 *
 * Zero for anything the mode cannot measure, which is what keeps a pool with
 * no trade count from claiming area on the trades map. Callers drop the zeroes
 * before handing the set to the treemap: a zero-area tile is invisible but
 * still costs the layout a slot.
 */
export function tileSizeFor(
  pool: {
    volume24hUsd: number | null
    reserveUsd: number | null
    trades24h?: { buys: number; sells: number } | null
  },
  mode: PoolTileMode,
): number {
  switch (mode) {
    case 'volume':
      return positiveOrZero(pool.volume24hUsd)
    case 'liquidity':
      return positiveOrZero(measurableReserveUsd(pool.reserveUsd))
    case 'trades': {
      const counts = pool.trades24h
      if (!counts) return 0
      return positiveOrZero(counts.buys + counts.sells)
    }
    case 'turnover':
      return positiveOrZero(volumeToTvl(pool.volume24hUsd, pool.reserveUsd))
  }
}

function positiveOrZero(value: number | null): number {
  if (value === null || !Number.isFinite(value) || value <= 0) return 0
  return value
}

/** Where the ramp saturates. A 15% day is already a very loud tile. */
export const MOVE_FULL_PCT = 15

/**
 * How much of the green or the red a tile takes for its 24h move, 0 to 100.
 *
 * Compressive rather than linear: most pools on a normal day sit inside a
 * couple of percent, and a linear ramp would paint that whole population the
 * same grey while saving the readable end for the two that already stand out
 * by size.
 *
 * Zero both for a pool that did not move and for one whose move nobody
 * published. The tile says which of the two it is in words.
 */
export function moveHeat(changePct: number | null): number {
  if (changePct === null || !Number.isFinite(changePct)) return 0
  return 100 * Math.min(1, Math.abs(changePct) / MOVE_FULL_PCT) ** 0.42
}

/** What fits in a tile, and how big: everything in px. */
export type PoolTileFit = {
  /** `row` puts the name and the move on one line, for short tiles. */
  layout: 'stack' | 'row' | 'bare'
  name: number
  /** How many lines the name may take before it is cut. */
  nameLines: 1 | 2
  move: number
  padding: number
  /** Quiet lines between the two: the venue first, then the figures. */
  details: number
}

/** Below this height three lines on top of each other would clip all three. */
const TILE_ROW_MAX_H = 58
const DETAIL_LINE = 16
/** The display face runs about this fraction of its size wide per letter. */
const DISPLAY_ASPECT = 0.56

export function poolTileFit(
  name: string,
  /** Characters in the move, its percent sign included. */
  moveLength: number,
  width: number,
  height: number,
): PoolTileFit {
  const padding = Math.min(width, height) < 110 ? 9 : 13
  const room = width - padding * 2
  if (room < 26 || height < 20) {
    return {
      layout: 'bare',
      name: 0,
      nameLines: 1,
      move: 0,
      padding,
      details: 0,
    }
  }
  if (height <= TILE_ROW_MAX_H) {
    const size = clamp(height * 0.36, 11, 16)
    return {
      layout: 'row',
      name: size,
      nameLines: 1,
      move: size,
      padding,
      details: 0,
    }
  }
  const letters = name.replace(/\s*\/\s*/g, '').length + 3
  const nameSize = clamp((room / letters) * 1.62, 13, 46)
  // An arrow (0.9 of the size) and the digits have to share the width too, and
  // a new token can be up five of them.
  const move = clamp(
    Math.min(room / Math.max(3.7, 0.9 + moveLength * 0.58), height * 0.2),
    12,
    64,
  )
  const nameLines = name.length * nameSize * DISPLAY_ASPECT > room ? 2 : 1
  const free =
    height - padding * 2 - nameLines * nameSize - move - DETAIL_LINE / 2
  return {
    layout: 'stack',
    name: nameSize,
    nameLines,
    move,
    padding,
    details: room < 58 ? 0 : clamp(Math.floor(free / DETAIL_LINE), 0, 3),
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/**
 * A tile's identity: the chain and the pool address, never the ticker.
 *
 * The whole reason the map keys on this. Two pools for tokens both called PYTH
 * are two different markets, and a symbol key would collapse them into one
 * tile whose selection state flickered between them.
 */
export function poolTileKey(pool: {
  network: string
  address: string
}): string {
  return `${pool.network}:${pool.address}`
}

/**
 * `uniswap_v3` → `Uniswap V3`, `orca` → `Orca`.
 *
 * Provider dex slugs are lowercase and underscore-joined. Version segments
 * stay uppercase because `Uniswap v3` reads as a typo next to `Orca`, and so
 * do the letters that stand for a kind of pool: `raydium-clmm` is Raydium CLMM.
 *
 * The provider ends a slug with the chain when an exchange is on several
 * (`uniswap-v4-bsc`). Every place this is read already names the chain.
 */
const VENUE_WORDS: Record<string, string> = {
  amm: 'AMM',
  clmm: 'CLMM',
  cpmm: 'CPMM',
  dlmm: 'DLMM',
  damm: 'DAMM',
  pumpswap: 'PumpSwap',
  pancakeswap: 'PancakeSwap',
  sushiswap: 'SushiSwap',
  quickswap: 'QuickSwap',
  aero: 'Aerodrome',
}

const CHAIN_SUFFIX =
  /[_-](?:solana|ethereum|eth|base|arbitrum|bsc|polygon(?:[_-]pos)?)$/i

export function titleCaseVenue(dexName: string | null): string | null {
  if (!dexName) return null
  const words = dexName
    .replace(CHAIN_SUFFIX, '')
    .split(/[_\-\s]+/)
    .filter(Boolean)
    .map((word) =>
      /^v\d+$/i.test(word)
        ? word.toUpperCase()
        : (VENUE_WORDS[word.toLowerCase()] ??
          word.charAt(0).toUpperCase() + word.slice(1)),
    )
  return words.length > 0 ? words.join(' ') : null
}

/**
 * Where a price impact sits on the three-step scale the panes colour by.
 *
 * The thresholds are the ones a trader acts on rather than round numbers: up
 * to 10 bps a market order is fine, up to 50 bps it is worth splitting or
 * waiting, and past that the size is moving the pool. Used for the bar colour
 * on the impact grid and the ladder's "vs best" column.
 */
export type ImpactTier = 'low' | 'moderate' | 'high'

export function impactTier(impact: number | null): ImpactTier | null {
  if (impact === null || !Number.isFinite(impact)) return null
  // Signed, not absolute. A negative reading means the quote's output prices
  // ABOVE its input, which on a real fill is the two USD references
  // disagreeing rather than free money: a live $1,000 WETH buy on Base quoted
  // -0.45%. Ranking that by magnitude painted a red "high impact" bar on the
  // cheapest fill on the board, which is the exact opposite of the truth.
  if (impact <= 0.001) return 'low'
  if (impact <= 0.005) return 'moderate'
  return 'high'
}

/**
 * Bar width for an impact reading, 0..1.
 *
 * Linear to 2%, which is where the bar is full: beyond that the exact length
 * stops being informative and the colour is doing the talking.
 */
export function impactBarFraction(impact: number | null): number {
  if (impact === null || !Number.isFinite(impact)) return 0
  return Math.min(1, Math.max(0, Math.abs(impact) / 0.02))
}

/**
 * Impact measured against a reference mid, for a quote that states none.
 *
 * Positive means the fill is WORSE than mid. Both sides must be positive
 * numbers or the answer is null: a zero mid would make every quote look
 * infinitely bad, and a zero fill is not a fill.
 */
export function impactVsMid(
  executionPrice: number | null,
  midPrice: number | null,
): number | null {
  if (executionPrice === null || midPrice === null) return null
  if (!(executionPrice > 0) || !(midPrice > 0)) return null
  return (midPrice - executionPrice) / midPrice
}

/**
 * `0x1234abcd…9876` — an address short enough for a tape row and still
 * checkable against a block explorer.
 *
 * Both ends are kept because that is how addresses are actually compared by
 * eye; a leading-only truncation makes every address from the same deployer
 * look identical.
 */
export function truncateAddress(
  address: string | null,
  lead = 6,
  tail = 4,
): string {
  if (!address) return ''
  if (address.length <= lead + tail + 1) return address
  return `${address.slice(0, lead)}…${address.slice(-tail)}`
}

/**
 * Buy share of a pool's flow, 0..1, from whichever pair of figures exists.
 *
 * Notionals first (what moved), counts second (how often), because a hundred
 * dust buys against one large sell is a pool being sold into, and the count
 * split alone would draw it as overwhelming demand.
 */
export function buyShare(
  buyValue: number | null,
  sellValue: number | null,
): number | null {
  if (buyValue === null || sellValue === null) return null
  const total = buyValue + sellValue
  if (!(total > 0)) return null
  return buyValue / total
}

/**
 * A USD size converted into units of the pair's quote leg.
 *
 * The impact tiers are asked for in dollars ("what does $10k cost me here")
 * but a quote is priced in the token being spent, and the quote leg is a
 * USD stable only most of the time. Null when the quote's USD price is
 * unknown, which is what collapses the tier grid instead of quoting a size
 * nobody asked for.
 */
export function usdToQuoteUnits(
  usd: number,
  quotePriceUsd: number | null,
): number | null {
  if (!(usd > 0)) return null
  if (quotePriceUsd === null || !(quotePriceUsd > 0)) return null
  return usd / quotePriceUsd
}

/**
 * Rank pools by turnover, then by volume for the ones with no liquidity
 * figure at all.
 *
 * Sorting happens on data refresh rather than per tick, and the comparator is
 * total so row identity stays stable between refreshes with equal keys.
 */
export function comparePoolsByTurnover(
  a: { volume24hUsd: number | null; reserveUsd: number | null },
  b: { volume24hUsd: number | null; reserveUsd: number | null },
): number {
  const ratioA = volumeToTvl(a.volume24hUsd, a.reserveUsd)
  const ratioB = volumeToTvl(b.volume24hUsd, b.reserveUsd)
  if (ratioA !== null && ratioB !== null && ratioA !== ratioB)
    return ratioB - ratioA
  if (ratioA !== null && ratioB === null) return -1
  if (ratioA === null && ratioB !== null) return 1
  return (b.volume24hUsd ?? 0) - (a.volume24hUsd ?? 0)
}

/**
 * Net flow per interval, derived from the swaps themselves.
 *
 * There is no liquidity-flow endpoint on either provider, so this is buys
 * minus sells in USD over each bucket of the trade feed — real money that
 * crossed the pool, not a modelled reserve delta. The bars are labelled as
 * net taker flow for exactly that reason: liquidity ADDED by an LP never
 * appears in a swap feed and is not in these numbers.
 */
export type FlowBucket = {
  /** Bucket start, epoch ms. */
  ts: number
  buyUsd: number
  sellUsd: number
  netUsd: number
}

export function bucketNetFlow(
  trades: Array<{ ts: number; side: 'buy' | 'sell'; amountUsd: number }>,
  bucketMs: number,
  bucketCount: number,
  now: number,
): Array<FlowBucket> {
  if (bucketMs <= 0 || bucketCount <= 0) return []
  // Anchored to the CURRENT bucket rather than to the newest print: a pool
  // that has not traded for ten minutes should show empty recent bars, not a
  // window that quietly slides back to whenever it last did.
  const latestStart = Math.floor(now / bucketMs) * bucketMs
  const buckets: Array<FlowBucket> = []
  for (let i = bucketCount - 1; i >= 0; i--) {
    buckets.push({
      ts: latestStart - i * bucketMs,
      buyUsd: 0,
      sellUsd: 0,
      netUsd: 0,
    })
  }
  const firstTs = buckets[0].ts
  for (const trade of trades) {
    if (!Number.isFinite(trade.amountUsd)) continue
    const index = Math.floor((trade.ts - firstTs) / bucketMs)
    const bucket = buckets[index]
    if (!bucket) continue
    if (trade.side === 'buy') bucket.buyUsd += trade.amountUsd
    else bucket.sellUsd += trade.amountUsd
    bucket.netUsd = bucket.buyUsd - bucket.sellUsd
  }
  return buckets
}

/**
 * How much time a swap feed really covers, and the bars that suit it.
 *
 * Providers return the last few hundred swaps, not the last hour. For a pool
 * that trades twice a minute that is a day; for the busiest pool on Solana it
 * is three minutes, and calling the sum of three minutes "last hour" is wrong
 * by a factor of twenty. So the feed says how far back it goes, and the bars
 * shrink until it fills the chart.
 */
export type FlowScale = {
  bucketMs: number
  bucketCount: number
  /** How far back the feed reaches, or null when it reaches further than asked. */
  coveredMs: number | null
}

/** A feed this long was cut by the provider. Its cap is 300, minus the rows
 *  that did not parse. */
const FULL_FEED = 250
const FLOW_STEPS_MS = [300_000, 60_000, 30_000, 10_000]
const FLOW_BARS = 18
const MIN_FLOW_BARS = 10

export function flowScale(
  trades: ReadonlyArray<{ ts: number }>,
  now: number,
): FlowScale {
  const widest = { bucketMs: FLOW_STEPS_MS[0], bucketCount: FLOW_BARS }
  if (trades.length < FULL_FEED) return { ...widest, coveredMs: null }
  let oldest = now
  for (const trade of trades) oldest = Math.min(oldest, trade.ts)
  const coveredMs = now - oldest
  if (coveredMs >= FLOW_STEPS_MS[0] * FLOW_BARS) {
    return { ...widest, coveredMs: null }
  }
  const bucketMs =
    FLOW_STEPS_MS.find((step) => coveredMs / step >= MIN_FLOW_BARS) ??
    FLOW_STEPS_MS[FLOW_STEPS_MS.length - 1]
  return {
    bucketMs,
    bucketCount: Math.min(
      FLOW_BARS,
      Math.max(MIN_FLOW_BARS, Math.ceil(coveredMs / bucketMs)),
    ),
    coveredMs,
  }
}

/** The window a total over this feed can honestly be called: an hour, or the
 *  minutes there are. */
export function flowWindowMinutes(scale: FlowScale): number {
  return scale.coveredMs === null
    ? 60
    : Math.min(60, Math.max(1, Math.round(scale.coveredMs / 60_000)))
}

/**
 * Buy and sell notionals over a trailing window of the same swap feed.
 *
 * The detail pane's pressure bar. Deliberately derived from the trades the flow
 * pane already fetched rather than from a provider's own 1h split: the two
 * panes sit side by side on one board, and a second number for the same hour
 * that disagreed by a rounding would read as one of them being broken.
 *
 * Prints older than the window and malformed notionals are skipped rather than
 * counted as zero, which is the same rule `bucketNetFlow` follows.
 */
export function sumFlowSince(
  trades: ReadonlyArray<{
    ts: number
    side: 'buy' | 'sell'
    amountUsd: number
  }>,
  sinceTs: number,
): { buyUsd: number; sellUsd: number } {
  let buyUsd = 0
  let sellUsd = 0
  for (const trade of trades) {
    if (trade.ts < sinceTs) continue
    if (!Number.isFinite(trade.amountUsd)) continue
    if (trade.side === 'buy') buyUsd += trade.amountUsd
    else sellUsd += trade.amountUsd
  }
  return { buyUsd, sellUsd }
}

/** Largest absolute net in a bucket set, for scaling the bars. */
export function peakAbsNet(buckets: Array<FlowBucket>): number {
  let peak = 0
  for (const bucket of buckets) {
    const magnitude = Math.abs(bucket.netUsd)
    if (magnitude > peak) peak = magnitude
  }
  return peak
}
