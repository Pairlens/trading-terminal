// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What a report asks the web first, and which pages it may use at all. */
import { baseOf } from './subject'
import { kindOf, readsPricesOnly } from './ask'
import type { WebSearchRequest } from '@pairlens/shared/plugin-types'
import type { AskKind, AskQuestion, ResearchAsk } from './ask'

type Named = { name: string; month: string; year: number; address: string }

/** What everybody writes about such a thing, whatever was asked. */
const ABOUT: Record<AskKind, (named: Named) => Array<string>> = {
  company: ({ name, month }) => [
    `why is ${name} stock moving this week`,
    `${name} stock news ${month}`,
  ],
  coin: ({ name, month }) => [
    `why is ${name} crypto moving this week`,
    `${name} crypto news ${month}`,
  ],
  token: ({ name, address }) => [`${name} token`, address],
  nft: ({ name, month }) => [
    `${name} NFT news ${month}`,
    `${name} NFT team roadmap`,
  ],
  event: ({ name, month }) => [name, `${name} latest news ${month}`],
  group: ({ name, month }) => [`${name} market ${month}`],
  topic: ({ name, month }) => [name, `${name} ${month}`],
}

/** What this question is about. These go first. */
const ASKED: Record<AskQuestion, (named: Named) => Array<string>> = {
  understand: ({ name, month }) => [
    `${name} latest quarterly results revenue by segment margin`,
    `${name} largest customers share of revenue risks`,
    `${name} guidance next quarter ${month}`,
  ],
  around: ({ name, year }) => [
    `${name} largest customers share of revenue ${year}`,
    `${name} main suppliers ${year}`,
    `how much of their revenue suppliers make with ${name}`,
  ],
  expect: ({ name, month }) => [
    `${name} next earnings date consensus estimate ${month}`,
    `${name} guidance next quarter analysts expect`,
    `${name} stock move after earnings last quarters`,
  ],
  chart: () => [],
  why: ({ name, month }) => [
    `${name} inflows outflows sellers buyers ${month}`,
    `${name} upcoming unlock upgrade ruling ${month}`,
  ],
  compare: ({ name, year }) => [
    `${name} compared with competitors ${year}`,
    `${name} market share rivals ${year}`,
  ],
  earns: ({ name, year }) => [
    `${name} protocol revenue fees ${year}`,
    `who gets ${name} fees burn staking buyback`,
  ],
  holders: ({ name }) => [
    `${name} token top holders creator wallet`,
    `${name} token rug pull audit unlock`,
  ],
  talk: ({ name, month }) => [
    `${name} trending ${month}`,
    `${name} community posts ${month}`,
  ],
  story: ({ name }) => [
    `${name} NFT history founders mint price`,
    `${name} NFT floor price all time high date`,
    `${name} NFT sold company new owner`,
  ],
  traits: ({ name, month }) => [
    `${name} NFT rare traits sales price`,
    `${name} NFT highest sales ${month}`,
  ],
  owners: ({ name }) => [
    `${name} NFT largest holders whales`,
    `${name} NFT unique owners distribution`,
  ],
  odds: ({ name }) => [
    `${name} forecast poll probability`,
    `${name} expert prediction`,
  ],
  settles: ({ name }) => [
    `${name} official rules date`,
    `${name} official announcement`,
  ],
  changes: ({ name, month }) => [
    `${name} key dates ${month}`,
    `${name} what to watch`,
  ],
  recovered: ({ name, month }) => [
    `${name} recovery after crash ${month}`,
    `${name} winners and losers ${month}`,
  ],
  traded: ({ name, month }) => [`${name} trading volume ${month}`],
  common: ({ name, month }) => [`${name} correlation ${month}`],
  coins: ({ name }) => [`${name} memecoin`, `${name} memecoin list`],
  nfts: ({ name }) => [`${name} NFT collection`, `${name} NFT floor price`],
  own: () => [],
}

/** As many as a search provider runs for one request. */
const FIRST_ROUND = 4

/** Null when nothing is to be read outside. */
export function firstSearches(
  ask: ResearchAsk,
  name: string,
  now = new Date(),
): WebSearchRequest | null {
  if (readsPricesOnly(ask)) return null
  const { about, question, words } = ask
  const named: Named = {
    name,
    month: now.toLocaleString('en', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }),
    year: now.getUTCFullYear(),
    address: about.kind === 'one' ? `"${baseOf(about.ref)}"` : name,
  }
  const others = ask.others?.length
    ? [`${name} vs ${ask.others.map((other) => other.name).join(' vs ')}`]
    : []
  const queries = [
    ...(words ? [words] : []),
    ...others,
    ...ASKED[question](named),
    ...ABOUT[kindOf(about)](named),
  ]
  return {
    objective: words
      ? `${words} (about ${name}, as of ${named.month})`
      : `What somebody who trades has to know about ${name} as of ${named.month}: ${queries.slice(0, 2).join('; ')}.`,
    search_queries: [...new Set(queries)]
      .slice(0, FIRST_ROUND)
      .map((query) => withSites(query, ask)),
    max_results: 16,
  }
}

const bareHost = (site: string) =>
  site
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/\/.*$/, '')

/** Search engines read `site:`. The pages are checked again when they come. */
export function withSites(
  query: string,
  { where, sites }: ResearchAsk,
): string {
  const hosts = where === 'sites' ? (sites ?? []).map(bareHost) : []
  return hosts.length > 0
    ? `${query} ${hosts.map((host) => `site:${host}`).join(' OR ')}`
    : query
}

/** Who speaks for a state, a court or a central bank. */
const OFFICIAL =
  /(^|\.)(gov|mil|int|gov\.[a-z]{2}|gob\.[a-z]{2}|gouv\.fr|bund\.de|europa\.eu|boj\.or\.jp)$/

/**
 * Whether a page may be used, by where they said it should read. An official
 * page is one of a public office, or of the thing itself: its own name is in
 * the address.
 */
export function pageAllowed(
  { where, sites = [], about }: ResearchAsk,
  name: string,
): (url: string) => boolean {
  if (where === 'everywhere') return () => true
  if (where === 'terminal') return () => false
  const hosts = sites.map(bareHost).filter(Boolean)
  const names = [
    name,
    ...(about.kind === 'one' ? [baseOf(about.ref)] : []),
  ].flatMap((word) => {
    const bare = word.toLowerCase().replace(/[^a-z0-9]/g, '')
    return bare.length > 2 ? [bare] : []
  })
  return (url) => {
    let host = ''
    try {
      host = bareHost(new URL(url).host)
    } catch {
      return false
    }
    if (where === 'sites')
      return hosts.some((site) => host === site || host.endsWith(`.${site}`))
    // `nvidia` in investor.nvidia.com, and not in nvidia-stock-news.com.
    const labels = host.split('.')
    return OFFICIAL.test(host) || names.some((bare) => labels.at(-2) === bare)
  }
}
