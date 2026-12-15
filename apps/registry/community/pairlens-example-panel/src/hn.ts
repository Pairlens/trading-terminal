// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The data side of the example: Hacker News search through Algolia's public
 * API. Keyless, served with an open CORS header, and declared in the
 * manifest's `network.hosts`, which is the only host this plugin can reach.
 *
 * Treat every response as untrusted input, even from an API you chose. Each
 * field is read and checked here, so the pane only ever sees the shape it
 * expects.
 */

export type Range = '1d' | '7d' | '30d'

const RANGE_SECONDS: Record<Range, number> = {
  '1d': 86_400,
  '7d': 7 * 86_400,
  '30d': 30 * 86_400,
}

export type Story = {
  id: string
  title: string
  /** The Hacker News discussion, always https. */
  url: string
  author: string
  points: number
  comments: number
  /** Unix seconds. */
  createdAt: number
}

export type Mentions = {
  /** Every matching story in the range, not just the ones fetched. */
  total: number
  /** The latest stories, newest first. */
  stories: Array<Story>
  from: number
  to: number
}

/**
 * Search words for the common bases. A ticker alone matches too much noise
 * (SOL, LINK and DOT are ordinary words), so a name is searched instead.
 */
const NAMES: Record<string, string> = {
  BTC: 'bitcoin',
  WBTC: 'bitcoin',
  ETH: 'ethereum',
  WETH: 'ethereum',
  SOL: 'solana',
  XRP: 'xrp',
  DOGE: 'dogecoin',
  ADA: 'cardano',
  BNB: 'binance',
  AVAX: 'avalanche',
  DOT: 'polkadot',
  LINK: 'chainlink',
  LTC: 'litecoin',
  XMR: 'monero',
  TRX: 'tron',
  TON: 'toncoin',
  USDT: 'tether',
  USDC: 'usdc',
}

/** The search term for a pair's base, or null when it would be noise. */
export function searchTermFor(base: string): string | null {
  const symbol = base.toUpperCase()
  if (symbol in NAMES) return NAMES[symbol]
  return /^[A-Z][A-Z0-9]{2,9}$/.test(symbol) ? symbol.toLowerCase() : null
}

const MAX_STORIES = 200
const CACHE_MS = 60_000
const cache = new Map<string, { at: number; value: Mentions }>()

const str = (v: unknown, max: number): string =>
  typeof v === 'string' ? v.slice(0, max) : ''
const count = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0

function readStory(hit: unknown): Story | null {
  if (typeof hit !== 'object' || hit === null) return null
  const h = hit as Record<string, unknown>
  const id = str(h['objectID'], 20)
  const title = str(h['title'], 300)
  const createdAt = count(h['created_at_i'])
  if (!/^\d+$/.test(id) || !title || !createdAt) return null
  return {
    id,
    title,
    url: `https://news.ycombinator.com/item?id=${id}`,
    author: str(h['author'], 40),
    points: count(h['points']),
    comments: count(h['num_comments']),
    createdAt,
  }
}

/** Stories that mention `term` in the last `range`, newest first. */
export async function fetchMentions(
  term: string,
  range: Range,
): Promise<Mentions> {
  const key = `${term}:${range}`
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value

  const to = Math.floor(Date.now() / 1000)
  const from = to - RANGE_SECONDS[range]
  const params = new URLSearchParams({
    query: term,
    tags: 'story',
    numericFilters: `created_at_i>${from}`,
    hitsPerPage: String(MAX_STORIES),
  })
  const res = await fetch(
    `https://hn.algolia.com/api/v1/search_by_date?${params}`,
  )
  if (!res.ok) throw new Error(`Hacker News search answered ${res.status}`)
  const body = (await res.json()) as { hits?: unknown; nbHits?: unknown }
  const stories = (Array.isArray(body.hits) ? body.hits : [])
    .map(readStory)
    .filter((s): s is Story => s !== null)
  const value: Mentions = {
    total: Math.max(count(body.nbHits), stories.length),
    stories,
    from,
    to,
  }
  cache.set(key, { at: Date.now(), value })
  return value
}

/**
 * Stories per bucket across the range: hours for a day, days otherwise.
 * Counts what was fetched, which is the latest 200 at most.
 */
export function bucketize(
  mentions: Mentions,
  range: Range,
): Array<{ t: number; v: number }> {
  const step = range === '1d' ? 3_600 : 86_400
  const start = Math.floor(mentions.from / step) * step
  const buckets = Math.ceil((mentions.to - start) / step)
  const counts = new Array<number>(buckets).fill(0)
  for (const story of mentions.stories) {
    const i = Math.floor((story.createdAt - start) / step)
    if (i >= 0 && i < buckets) counts[i] += 1
  }
  return counts.map((v, i) => ({ t: start + i * step, v }))
}
