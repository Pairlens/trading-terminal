// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The places traders read, and the address of each one about what is on the
 * chart.
 *
 * `about` answers with an address or with nothing. Nothing is an answer: there
 * is no pump.fun page for NVIDIA, and the panel then shows its start page
 * instead of a search with no results.
 *
 * Every address here is the site's own public search or page. No key, no API,
 * and nothing is asked of the site until the person opens it.
 */
import type { Subject } from './subject'

export const SITE_IDS = [
  'x',
  'reddit',
  'youtube',
  'google-news',
  'tradingview',
  'stocktwits',
  'dexscreener',
  'pump-fun',
  'coingecko',
] as const

/** Saved in boards (`overrides.site`), so an id is never renamed. */
export type SiteId = (typeof SITE_IDS)[number]

/** What each site is good for, said under its name. Keys of the catalog. */
export const SITE_HINTS: Readonly<Record<SiteId, string>> = {
  x: 'webPane.hints.x',
  reddit: 'webPane.hints.reddit',
  youtube: 'webPane.hints.youtube',
  'google-news': 'webPane.hints.googleNews',
  tradingview: 'webPane.hints.tradingview',
  stocktwits: 'webPane.hints.stocktwits',
  dexscreener: 'webPane.hints.dexscreener',
  'pump-fun': 'webPane.hints.pumpFun',
  coingecko: 'webPane.hints.coingecko',
}

/** What to look for, when the person picked one of several. */
export type Look = 'ticker' | 'name' | 'contract'

export type Site = {
  id: SiteId
  /** A name, so it is the same in every language. */
  name: string
  /** Every address that is this site. */
  hosts: ReadonlyArray<string>
  home: string
  /** Its page about a subject, or nothing when it has none. */
  about: (subject: Subject, look?: Look) => string | null
  /** Its search, for words somebody typed. */
  search?: (words: string) => string
}

const q = encodeURIComponent

const ONCHAIN: ReadonlySet<Subject['cls']> = new Set(['dex', 'memecoin'])

/** Words that say nothing in a search for a question. */
const FILLER = new Set(
  'a an and any are as at be before by do does end for from has have how if in is it of on or over than that the there this to up what when which who will with'.split(
    ' ',
  ),
)

/** "Will the Fed cut rates in January?" is searched as "Fed cut rates January". */
export function keywords(question: string): string {
  const words = question
    .replace(/[?!.,:;"“”()]/g, ' ')
    .split(/\s+/)
    .filter((word) => word && !FILLER.has(word.toLowerCase()))
  return words.slice(0, 5).join(' ')
}

/** What a person would type. A bare "DOGE" finds a government office. */
function phrase(subject: Subject, look?: Look): string | null {
  if (subject.cls === 'prediction') {
    return subject.name ? keywords(subject.name) : null
  }
  if (look === 'contract') return subject.address
  if (look === 'ticker' && subject.ticker) return subject.ticker
  if (subject.name) return subject.name
  if (!subject.ticker) return subject.address
  return subject.cls === 'stocks'
    ? `${subject.ticker} stock`
    : `${subject.ticker} crypto`
}

/** X finds posts by cashtag and by contract; a coin on a chain needs both. */
function onX(subject: Subject, look?: Look): string | null {
  if (look === 'name') return subject.name
  if (look === 'contract') return subject.address
  const tag = subject.ticker ? `$${subject.ticker}` : null
  if (look === 'ticker') return tag
  if (ONCHAIN.has(subject.cls) && subject.address) {
    return tag ? `${subject.address} OR ${tag}` : subject.address
  }
  return tag ?? phrase(subject)
}

/** "Dogecoin" is `dogecoin` in CoinGecko's addresses, most of the time. */
function slug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

const CRYPTO: ReadonlySet<Subject['cls']> = new Set([
  'spot',
  'perp',
  'dex',
  'memecoin',
])

export const SITES: Readonly<Record<SiteId, Site>> = {
  x: {
    id: 'x',
    name: 'X',
    hosts: ['x.com', 'twitter.com'],
    home: 'https://x.com/home',
    about: (subject, look) => {
      const words = onX(subject, look)
      // `live` is "Latest": what was said now, not what was liked most.
      return words && `https://x.com/search?q=${q(words)}&f=live`
    },
    search: (words) => `https://x.com/search?q=${q(words)}&f=live`,
  },
  reddit: {
    id: 'reddit',
    name: 'Reddit',
    hosts: ['reddit.com'],
    home: 'https://www.reddit.com/',
    about: (subject, look) => {
      const words = phrase(subject, look)
      return words && `https://www.reddit.com/search/?q=${q(words)}&sort=new`
    },
    search: (words) => `https://www.reddit.com/search/?q=${q(words)}`,
  },
  youtube: {
    id: 'youtube',
    name: 'YouTube',
    hosts: ['youtube.com', 'youtu.be'],
    home: 'https://www.youtube.com/',
    about: (subject, look) => {
      const words = phrase(subject, look)
      // `sp` is YouTube's own filter for videos of this week.
      return (
        words &&
        `https://www.youtube.com/results?search_query=${q(words)}&sp=EgIIAw%253D%253D`
      )
    },
    search: (words) =>
      `https://www.youtube.com/results?search_query=${q(words)}`,
  },
  'google-news': {
    id: 'google-news',
    name: 'Google News',
    hosts: ['news.google.com'],
    home: 'https://news.google.com/',
    about: (subject, look) => {
      if (look === 'contract') return null
      const words =
        subject.ticker || subject.name ? phrase(subject, look) : null
      return (
        words && `https://news.google.com/search?q=${q(`${words} when:7d`)}`
      )
    },
    search: (words) => `https://news.google.com/search?q=${q(words)}`,
  },
  tradingview: {
    id: 'tradingview',
    name: 'TradingView',
    hosts: ['tradingview.com'],
    home: 'https://www.tradingview.com/ideas/',
    about: (subject) => {
      if (!subject.ticker || ONCHAIN.has(subject.cls)) return null
      const symbol =
        subject.cls === 'stocks' ? subject.ticker : `${subject.ticker}USD`
      return `https://www.tradingview.com/symbols/${q(symbol)}/ideas/`
    },
  },
  stocktwits: {
    id: 'stocktwits',
    name: 'StockTwits',
    hosts: ['stocktwits.com'],
    home: 'https://stocktwits.com/',
    about: (subject) => {
      if (!subject.ticker || ONCHAIN.has(subject.cls)) return null
      const symbol =
        subject.cls === 'stocks' ? subject.ticker : `${subject.ticker}.X`
      return `https://stocktwits.com/symbol/${q(symbol)}`
    },
  },
  dexscreener: {
    id: 'dexscreener',
    name: 'DexScreener',
    hosts: ['dexscreener.com'],
    home: 'https://dexscreener.com/',
    about: ({ cls, chain, address }) =>
      ONCHAIN.has(cls) && chain && address
        ? `https://dexscreener.com/${chain}/${q(address)}`
        : null,
  },
  'pump-fun': {
    id: 'pump-fun',
    name: 'pump.fun',
    hosts: ['pump.fun'],
    home: 'https://pump.fun/board',
    about: ({ cls, chain, address }) =>
      cls === 'memecoin' && chain === 'solana' && address
        ? `https://pump.fun/coin/${q(address)}`
        : null,
  },
  coingecko: {
    id: 'coingecko',
    name: 'CoinGecko',
    hosts: ['coingecko.com'],
    home: 'https://www.coingecko.com/',
    about: ({ cls, name }) =>
      CRYPTO.has(cls) && name
        ? `https://www.coingecko.com/en/coins/${slug(name)}`
        : null,
  },
}

/** In the order people reach for them, per kind of thing. */
const ORDER: Partial<Record<Subject['cls'], ReadonlyArray<SiteId>>> = {
  memecoin: [
    'x',
    'dexscreener',
    'pump-fun',
    'reddit',
    'youtube',
    'google-news',
  ],
  dex: ['x', 'dexscreener', 'reddit', 'youtube', 'google-news', 'coingecko'],
  stocks: [
    'x',
    'stocktwits',
    'youtube',
    'reddit',
    'google-news',
    'tradingview',
  ],
  prediction: ['x', 'google-news', 'reddit', 'youtube'],
  nft: ['x', 'reddit', 'youtube', 'google-news'],
}
const EVERYONE: ReadonlyArray<SiteId> = [
  'x',
  'reddit',
  'youtube',
  'google-news',
  'tradingview',
  'stocktwits',
]

/** The sites that have something about this, best first. */
export function sitesFor(subject: Subject | null): Array<Site> {
  if (!subject) return EVERYONE.map((id) => SITES[id])
  return (ORDER[subject.cls] ?? EVERYONE)
    .map((id) => SITES[id])
    .filter((site) => site.about(subject) !== null)
}

export function isSiteId(value: unknown): value is SiteId {
  return typeof value === 'string' && Object.hasOwn(SITES, value)
}

/** What can be looked for, when there is more than one way to say it. */
export function looksFor(
  site: Site,
  subject: Subject,
): Array<{ look: Look; says: string }> {
  if (subject.cls === 'prediction' || subject.cls === 'nft') return []
  const looks: Array<{ look: Look; says: string | null }> = [
    {
      look: 'ticker',
      says:
        subject.ticker &&
        (site.id === 'x' ? `$${subject.ticker}` : subject.ticker),
    },
    { look: 'name', says: subject.name },
    { look: 'contract', says: subject.address },
  ]
  const seen = new Set<string>()
  const found = looks.flatMap(({ look, says }) => {
    const url = says && site.about(subject, look)
    if (!url || seen.has(url)) return []
    seen.add(url)
    return [{ look, says }]
  })
  return found.length > 1 ? found : []
}
