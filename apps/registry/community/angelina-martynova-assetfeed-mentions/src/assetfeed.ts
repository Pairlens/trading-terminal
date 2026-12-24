/**
 * The data side of the pane: one request to the AssetFeed chart endpoint.
 *
 * The answer is daily, one value per UTC day. Every response is treated as
 * untrusted input: each field is checked here, so the pane only ever sees the
 * shape it expects. A failed request comes back as a plain message, never as
 * a throw, and the message is the API's own words whenever it sent any.
 */

export type AssetClass = 'crypto' | 'stock' | 'etf' | 'forex' | 'commodity'
export type Kind = 'mentions' | 'index'

export const ASSET_CLASSES: ReadonlyArray<{
  value: AssetClass
  label: string
}> = [
  { value: 'crypto', label: 'Crypto' },
  { value: 'stock', label: 'Stock' },
  { value: 'etf', label: 'ETF' },
  { value: 'forex', label: 'Forex' },
  { value: 'commodity', label: 'Commodity' },
]

/** The history lengths the pane offers, in days. */
export const DAY_CHOICES = [3, 7] as const

/** What every request asks for. A shorter range is cut from the same answer. */
export const FETCH_DAYS = 7

export type Point = {
  /** A UTC day, `YYYY-MM-DD`. */
  date: string
  /** `null` when the API has no value for the day. */
  value: number | null
}

export type Series = {
  /** What AssetFeed matched the request to. */
  identifier: string
  name: string | null
  points: Array<Point>
}

export type Outcome =
  { ok: true; series: Series } | { ok: false; message: string }

export type Query = {
  assetClass: AssetClass
  identifier: string
  kind: Kind
}

const ENDPOINT = 'https://api.assetfeed.com/api/v2/get_chart_data'
const MAX_POINTS = 400
/** The numbers are daily, so one answer is good for a few hours. */
const CACHE_MS = 4 * 60 * 60_000
const DAY = /^\d{4}-\d{2}-\d{2}$/

/**
 * The chart endpoint takes a coin's symbol or its slug. A few tickers belong to
 * a different token there, so the well known coins are asked by slug.
 */
const COIN_SLUGS: Readonly<Record<string, string>> = {
  BTC: 'bitcoin',
  ETH: 'ethereum',
  SOL: 'solana',
  DOGE: 'dogecoin',
  ADA: 'cardano',
  TRX: 'tron',
  XRP: 'xrp',
  BNB: 'bnb',
  LINK: 'chainlink',
  AVAX: 'avalanche',
  DOT: 'polkadot-new',
  LTC: 'litecoin',
  BCH: 'bitcoin-cash',
  SHIB: 'shiba-inu',
  UNI: 'uniswap',
  ATOM: 'cosmos',
  XLM: 'stellar',
  HBAR: 'hedera',
  NEAR: 'near-protocol',
  APT: 'aptos',
  ARB: 'arbitrum',
  OP: 'optimism-ethereum',
  ETC: 'ethereum-classic',
  FIL: 'filecoin',
  ICP: 'internet-computer',
  XMR: 'monero',
  POL: 'polygon-ecosystem-token',
  MATIC: 'polygon-ecosystem-token',
  TON: 'gram',
  USDT: 'tether',
  USDC: 'usd-coin',
}

const COMMODITY_SLUGS: Readonly<Record<string, string>> = {
  XAU: 'gold',
  XAUT: 'gold',
  PAXG: 'gold',
  XAG: 'silver',
  XPT: 'platinum',
  XPD: 'palladium',
  CL: 'wti',
  BZ: 'brent',
  NG: 'natural-gas',
  HG: 'copper',
}

/** A contract or mint address is far longer than any ticker. */
const TICKER = /^[A-Z0-9][A-Z0-9.-]{0,11}$/

/** A venue of Alpaca lists stocks; the other venues list crypto. */
export function defaultClass(venue: string): AssetClass {
  return venue === 'alpaca' ? 'stock' : 'crypto'
}

/**
 * The identifier to send for a pair's base asset, or null when the base is not a
 * ticker and nothing should be sent. AssetFeed names a commodity by slug, a
 * forex pair as EUR-USD, a stock by ticker.
 */
export function identifierFor(
  base: string,
  assetClass: AssetClass,
  quote = '',
): string | null {
  const symbol = base.trim().replace(/^\$/, '').toUpperCase()
  if (!TICKER.test(symbol)) return null
  if (assetClass === 'crypto') {
    return Object.hasOwn(COIN_SLUGS, symbol) ? COIN_SLUGS[symbol] : symbol
  }
  if (assetClass === 'forex' && quote.trim() !== '') {
    return `${symbol}-${quote.trim().toUpperCase()}`
  }
  if (assetClass === 'commodity') {
    return Object.hasOwn(COMMODITY_SLUGS, symbol)
      ? COMMODITY_SLUGS[symbol]
      : symbol.toLowerCase()
  }
  return symbol
}

/** The saved key, trimmed, or null when there is none. */
export function readKey(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const key = value.trim()
  return key === '' ? null : key
}

/** A header value the browser will accept: printable ASCII, no spaces. */
export function isHeaderSafe(key: string): boolean {
  return /^[!-~]+$/.test(key)
}

export function buildUrl(query: Query): string {
  const params = new URLSearchParams({
    class: query.assetClass,
    identifier: query.identifier,
    kind: query.kind,
    days: String(FETCH_DAYS),
  })
  return `${ENDPOINT}?${params}`
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Reads `{ data: { asset: { identifier, name }, series: [{ date, value }] } }`.
 * Returns null for anything else, so a changed answer never reaches the pane
 * half understood. A post count below zero and an index outside 0 to 100 are
 * not values the pane can draw, so they make the answer unreadable too.
 */
export function parseSeries(
  body: unknown,
  kind: Kind = 'mentions',
): Series | null {
  const max = kind === 'index' ? 100 : Number.MAX_SAFE_INTEGER
  if (!isRecord(body) || !isRecord(body['data'])) return null
  const { asset, series } = body['data']
  if (!isRecord(asset) || typeof asset['identifier'] !== 'string') return null
  if (!Array.isArray(series) || series.length > MAX_POINTS) return null

  const points: Array<Point> = []
  for (const row of series as Array<unknown>) {
    if (!isRecord(row)) return null
    const date = row['date']
    const value = row['value']
    if (typeof date !== 'string' || !DAY.test(date.slice(0, 10))) return null
    if (
      value !== null &&
      (typeof value !== 'number' || !(value >= 0 && value <= max))
    )
      return null
    points.push({ date: date.slice(0, 10), value })
  }
  points.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  const name = asset['name']
  return {
    identifier: asset['identifier'].slice(0, 80),
    name: typeof name === 'string' ? name.slice(0, 80) : null,
    points,
  }
}

/** The API's own message from `{ error: { message } }`, or null. */
export function readErrorMessage(text: string): string | null {
  try {
    const body: unknown = JSON.parse(text)
    if (isRecord(body) && isRecord(body['error'])) {
      const message = body['error']['message']
      if (typeof message === 'string' && message.trim() !== '') {
        return message.trim()
      }
    }
  } catch {
    // not JSON
  }
  return null
}

/** What to show when the API answers with an error status. */
export function describeFailure(status: number, text: string): string {
  const message = readErrorMessage(text)
  return message
    ? `${message} (${status})`
    : `AssetFeed answered with status ${status}.`
}

const cache = new Map<string, { at: number; series: Series }>()

export function clearCache(): void {
  cache.clear()
}

/** One request. Never throws; every failure comes back as a message. */
export async function fetchSeries(key: string, query: Query): Promise<Outcome> {
  const fail = (message: string): Outcome => ({
    ok: false,
    message: key === '' ? message : message.split(key).join('…'),
  })
  if (key === '') return fail('No AssetFeed key is saved.')
  if (!isHeaderSafe(key)) {
    return fail(
      'The saved key has characters a key cannot have. Paste it again.',
    )
  }

  const url = buildUrl(query)
  const cacheKey = `${key}\n${url}`
  const hit = cache.get(cacheKey)
  if (hit && Date.now() - hit.at < CACHE_MS) {
    return { ok: true, series: hit.series }
  }

  let res: Response
  try {
    res = await fetch(url, {
      headers: { Accept: 'application/json', 'X-Api-Token': key },
    })
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'network error'
    return fail(`Could not reach AssetFeed: ${detail}`)
  }

  let text = ''
  try {
    text = await res.text()
  } catch {
    // the status below still tells the story
  }
  if (!res.ok) return fail(describeFailure(res.status, text))

  let series: Series | null = null
  try {
    series = parseSeries(JSON.parse(text), query.kind)
  } catch {
    // handled below
  }
  if (!series) {
    return fail('AssetFeed sent an answer this plugin does not understand.')
  }
  cache.set(cacheKey, { at: Date.now(), series })
  return { ok: true, series }
}
