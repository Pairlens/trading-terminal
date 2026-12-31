/**
 * The data side: two read-only calls to the public BTB Finance API. No key,
 * open CORS header, and `btb.finance` is the only host in the manifest.
 *
 * Every field is checked here. A number that is missing stays null, so the
 * pane shows it as unknown and never as zero.
 */

export type Range = '24h' | '7d' | '30d'

const EARNED: Record<Range, { field: string; sort: string; days: number }> = {
  '24h': { field: 'last24h', sort: 'earned24h', days: 1 },
  '7d': { field: 'last7d', sort: 'earned7d', days: 7 },
  '30d': { field: 'last30d', sort: 'earned30d', days: 30 },
}

export type Spread = {
  id: string
  symbol: string
  longVenue: string
  shortVenue: string
  /** Funding of the range after estimated fees, in % of one side. */
  netPct: number | null
  /** The same before fees. */
  grossPct: number | null
  /** Opening and closing both sides once, taker fees, in % of one side. */
  feesPct: number | null
  /** The spread of this moment as a yearly rate. */
  nowAprPct: number | null
  priceGapPct: number | null
  warnings: Array<string>
}

export type SpreadList = {
  spreads: Array<Spread>
  /** Unix milliseconds, or null when the API did not say. */
  updatedAt: number | null
  venues: number | null
}

export type History = {
  bars: Array<{ t: number; v: number | null }>
  barHours: number | null
  /** The API is still collecting this pair's past. */
  stillReading: boolean
}

/** Markets under this size, or with prices further apart, are left out of the all coins view. */
export const MIN_MARKET_USD = 1_000_000
export const MAX_PRICE_GAP_PCT = 1

const HOST = 'https://btb.finance/api/v1/perps'
const CACHE_MS = 60_000
const MAX_CACHED = 30
const TIMEOUT_MS = 20_000
const cache = new Map<string, { at: number; value: unknown }>()

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Obj) : {}
const list = (v: unknown): Array<unknown> => (Array.isArray(v) ? v : [])
const num = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null
const str = (v: unknown, max: number): string =>
  typeof v === 'string' ? v.slice(0, max) : ''
const time = (v: unknown): number | null => num(Date.parse(str(v, 40)))

/** Wrapped coins share the perp of the coin itself. */
const WRAPPED: Record<string, string> = {
  WBTC: 'BTC',
  CBBTC: 'BTC',
  WETH: 'ETH',
  WSOL: 'SOL',
  WBNB: 'BNB',
}

/** The perp symbol for a pair's base, or null when it cannot be one. */
export function symbolFor(base: string): string | null {
  const symbol = base.toUpperCase()
  if (!/^[A-Z0-9]{1,20}$/.test(symbol)) return null
  return WRAPPED[symbol] ?? symbol
}

async function get(tool: string, params: Record<string, string>): Promise<Obj> {
  const url = `${HOST}/${tool}?${new URLSearchParams(params)}`
  const stop = new AbortController()
  const timer = setTimeout(() => stop.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(url, { signal: stop.signal })
    if (res.status === 429) {
      throw new Error('Too many requests to BTB Finance. Wait a minute.')
    }
    if (!res.ok) throw new Error(`BTB Finance answered ${res.status}`)
    return obj(await res.json())
  } catch (e) {
    if (stop.signal.aborted) {
      throw new Error('BTB Finance did not answer in time.')
    }
    throw e
  } finally {
    clearTimeout(timer)
  }
}

async function cached<T>(
  key: string,
  fresh: boolean,
  read: () => Promise<T>,
): Promise<T> {
  const hit = cache.get(key)
  if (!fresh && hit && Date.now() - hit.at < CACHE_MS) return hit.value as T
  const value = await read()
  cache.delete(key)
  cache.set(key, { at: Date.now(), value })
  const oldest = cache.keys().next().value
  if (cache.size > MAX_CACHED && oldest !== undefined) cache.delete(oldest)
  return value
}

export function readSpread(raw: unknown, range: Range): Spread | null {
  const o = obj(raw)
  const symbol = str(o['symbol'], 24)
  const longVenue = str(o['longVenue'], 40)
  const shortVenue = str(o['shortVenue'], 40)
  if (!symbol || !longVenue || !shortVenue) return null
  const earned = obj(obj(o['earned'])[EARNED[range].field])
  return {
    id: `${symbol}|${longVenue}|${shortVenue}`,
    symbol,
    longVenue,
    shortVenue,
    netPct: num(earned['afterFeesPct']),
    grossPct: num(earned['beforeFeesPct']),
    feesPct: num(o['estRoundTripFeesPct']),
    nowAprPct: num(o['spreadAprPct']),
    priceGapPct: num(o['priceGapPct']),
    warnings: list(o['warnings'])
      .map((w) => str(w, 400))
      .filter((w) => w !== '')
      .slice(0, 5),
  }
}

/** Venue pairs of one coin, or the best pair of every coin when `symbol` is null. */
export function fetchSpreads(
  symbol: string | null,
  range: Range,
  fresh = false,
): Promise<SpreadList> {
  const params: Record<string, string> = {
    mode: 'perp_vs_perp',
    sort: EARNED[range].sort,
    minAprPct: '0',
    limit: '40',
  }
  if (symbol) {
    params['symbol'] = symbol
    params['allPairs'] = 'true'
  } else {
    params['minMarketUsd'] = String(MIN_MARKET_USD)
    params['maxPriceGapPct'] = String(MAX_PRICE_GAP_PCT)
  }
  return cached(`spreads:${symbol ?? '*'}:${range}`, fresh, async () => {
    const body = await get('funding_arb', params)
    if (!Array.isArray(body['opportunities'])) {
      throw new Error('BTB Finance sent an answer this pane cannot read.')
    }
    return {
      spreads: body['opportunities']
        .map((o) => readSpread(o, range))
        .filter((s): s is Spread => s !== null),
      updatedAt: time(body['updatedAt']),
      venues: num(body['reporting']),
    }
  })
}

/** What one pair paid over the range, as bars, before fees. */
export function fetchHistory(spread: Spread, range: Range): Promise<History> {
  return cached(`history:${spread.id}:${range}`, false, async () => {
    const body = await get('funding_past', {
      symbol: spread.symbol,
      longVenue: spread.longVenue,
      shortVenue: spread.shortVenue,
      days: String(EARNED[range].days),
    })
    const bars: History['bars'] = []
    for (const raw of list(body['bars']).slice(0, 1_000)) {
      const bar = obj(raw)
      const from = time(bar['from'])
      if (from !== null) {
        bars.push({ t: Math.floor(from / 1000), v: num(bar['pct']) })
      }
    }
    return {
      bars,
      barHours: num(body['barHours']),
      stillReading: body['stillReading'] === true,
    }
  })
}
