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

/** The history lengths the API accepts. */
export const DAY_CHOICES = [3, 7, 14, 30, 90, 180, 365] as const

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
  days: number
}

const ENDPOINT = 'https://api.assetfeed.com/api/v2/get_chart_data'
const MAX_POINTS = 400
const CACHE_MS = 5 * 60_000
const DAY = /^\d{4}-\d{2}-\d{2}$/

/**
 * AssetFeed names a coin by a slug. Asking by ticker works for most coins but
 * a few tickers belong to a different token there, so these are asked by slug.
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

/** The identifier to send for a pair's base asset. */
export function identifierFor(base: string, assetClass: AssetClass): string {
  const symbol = base.trim().toUpperCase()
  if (assetClass === 'crypto' && Object.hasOwn(COIN_SLUGS, symbol)) {
    return COIN_SLUGS[symbol]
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
    days: String(query.days),
  })
  return `${ENDPOINT}?${params}`
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Reads `{ data: { asset: { identifier, name }, series: [{ date, value }] } }`.
 * Returns null for anything else, so a changed answer never reaches the pane
 * half understood.
 */
export function parseSeries(body: unknown): Series | null {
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
      (typeof value !== 'number' || !Number.isFinite(value))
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
    series = parseSeries(JSON.parse(text))
  } catch {
    // handled below
  }
  if (!series) {
    return fail('AssetFeed sent an answer this plugin does not understand.')
  }
  cache.set(cacheKey, { at: Date.now(), series })
  return { ok: true, series }
}
