// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What a report asks the web first, and which pages it may use at all. */
import { baseOf } from './subject'
import { kindOf, readsPricesOnly } from './ask'
import type { WebSearchRequest } from '@pairlens/shared/plugin-types'
import type { AskKind, AskQuestion, ResearchAsk } from './ask'

type Named = {
  name: string
  month: string
  year: number
  address: string
  kind: AskKind
}

const aboutCoin = ({ name, month }: Named) => [
  `why is ${name} crypto moving this week`,
  `${name} crypto news ${month}`,
]
const aboutToken = ({ name, address }: Named) => [`${name} token`, address]

/** What everybody writes about such a thing, whatever was asked. */
const ABOUT: Record<AskKind, (named: Named) => Array<string>> = {
  company: ({ name, month }) => [
    `why is ${name} stock moving this week`,
    `${name} stock news ${month}`,
  ],
  fund: ({ name, month }) => [
    `why is ${name} ETF moving this week`,
    `${name} ETF news ${month}`,
  ],
  money: aboutCoin,
  network: aboutCoin,
  project: aboutCoin,
  coin: aboutCoin,
  meme: aboutCoin,
  stable: ({ name, month }) => [
    `${name} stablecoin news ${month}`,
    `${name} stablecoin issuer`,
  ],
  metal: ({ name, month }) => [
    `${name} gold token news ${month}`,
    `why is gold moving this week`,
  ],
  macro: ({ name, month }) => [
    `why is ${name} moving against the dollar this week`,
    `${name} central bank inflation ${month}`,
  ],
  token: aboutToken,
  memecoin: aboutToken,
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
  why: ({ name, month, kind }) =>
    kind === 'company' || kind === 'fund' || kind === 'macro'
      ? [
          `${name} analysts reasons rally sell-off ${month}`,
          `${name} what to watch next ${month}`,
        ]
      : kind === 'nft'
        ? [
            `${name} NFT floor price why ${month}`,
            `${name} NFT sellers buyers ${month}`,
          ]
        : [
            `${name} inflows outflows sellers buyers ${month}`,
            `${name} upcoming unlock upgrade ruling ${month}`,
          ],
  compare: ({ name, year }) => [
    `${name} compared with competitors ${year}`,
    `${name} market share rivals ${year}`,
  ],
  worth: ({ name, month, year }) => [
    `${name} valuation price to earnings against its history ${month}`,
    `${name} forward multiple compared with peers ${year}`,
    `${name} expected growth analysts ${month}`,
  ],
  inside: ({ name, month }) => [
    `${name} ETF top holdings weights ${month}`,
    `${name} ETF expense ratio leverage prospectus`,
  ],
  flows: ({ name, month, kind }) =>
    kind === 'fund'
      ? [
          `${name} ETF inflows outflows ${month}`,
          `${name} ETF largest holders 13F`,
        ]
      : [
          `${name} ETF inflows outflows this week ${month}`,
          `${name} whales long-term holders selling buying ${month}`,
          `${name} companies treasuries miners selling ${month}`,
        ],
  history: ({ name, year }) => [
    `${name} past crashes how long until it recovered`,
    `${name} price history cycles compared with ${year}`,
  ],
  ahead: ({ name, month, kind }) =>
    kind === 'macro'
      ? [
          `${name} central bank meeting dates ${month}`,
          `${name} economic calendar next weeks ${month}`,
        ]
      : [
          `${name} upgrade roadmap date ${month}`,
          `${name} ETF ruling deadline court regulator ${month}`,
          `${name} upcoming events ${month}`,
        ],
  risks: ({ name, year }) => [
    `${name} risks criticism ${year}`,
    `${name} hack outage exploit lawsuit`,
    `${name} regulator investigation ${year}`,
  ],
  crowd: ({ name, month }) => [
    `${name} funding rate open interest ${month}`,
    `${name} liquidations long short ratio this week`,
  ],
  uses: ({ name, month, year }) => [
    `what is ${name} crypto used for`,
    `${name} active users transactions fees ${month}`,
    `${name} adoption growth ${year}`,
  ],
  supply: ({ name, month }) => [
    `${name} token unlock schedule ${month}`,
    `${name} circulating supply maximum supply allocation`,
    `${name} burn buyback issuance per year`,
  ],
  backing: ({ name, month }) => [
    `${name} reserves attestation report ${month}`,
    `${name} redemption terms issuer`,
    `${name} reserves audit criticism`,
  ],
  peg: ({ name, month }) => [
    `${name} depeg history dates lowest price`,
    `${name} depeg risk liquidity ${month}`,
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
  reports: ({ name, month }) => [
    `${name} earnings dates ${month}`,
    `${name} earnings preview consensus estimates ${month}`,
  ],
  explain: ({ name, month }) => [
    `${name} explained`,
    `how does ${name} work who makes money`,
    `${name} latest ${month}`,
  ],
  companies: ({ name, year }) => [
    `listed companies exposed to ${name} ${year}`,
    `${name} stocks share of revenue`,
    `${name} suppliers and makers publicly traded`,
  ],
  coins: ({ name }) => [`${name} memecoin`, `${name} memecoin list`],
  nfts: ({ name }) => [`${name} NFT collection`, `${name} NFT floor price`],
  own: () => [],
}

/** A search is a line. What is longer is a question, and finds nothing. */
const LINE = 160

/**
 * The start of a long question, up to the end of a sentence or of a word. What
 * comes after it is for the second round, where a model picks its own searches.
 */
export function searchLine(words: string): string {
  const text = words.trim().replace(/\s+/g, ' ')
  if (text.length <= LINE) return text
  const start = text.slice(0, LINE + 1)
  const sentence = start.search(/[.?!:;。？！](?=\s)[^.?!:;。？！]*$/)
  if (sentence > LINE / 3) return start.slice(0, sentence + 1)
  const space = start.lastIndexOf(' ')
  return start.slice(0, space > 0 ? space : LINE)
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
  const kind = kindOf(about)
  const line = searchLine(name)
  const named: Named = {
    name: line,
    kind,
    month: now.toLocaleString('en', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }),
    year: now.getUTCFullYear(),
    address: about.kind === 'one' ? `"${baseOf(about.ref)}"` : line,
  }
  const others = ask.others?.length
    ? [`${name} vs ${ask.others.map((other) => other.name).join(' vs ')}`]
    : []
  const queries = [
    ...(words ? [searchLine(words)] : []),
    ...others,
    ...ASKED[question](named),
    ...ABOUT[kind](named),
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

/** A search as somebody would say it, without what is only for the engine. */
export const withoutSites = (query: string): string =>
  query.replace(/(\s+(OR\s+)?site:\S+)+$/, '')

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
