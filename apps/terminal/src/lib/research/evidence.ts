// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the terminal itself knows about an instrument, read for a report.
 *
 * Every read is one the assistant can make too, and every kind of instrument
 * has its own list of them. They run at once and none is needed: a venue that
 * is slow, a page the user is not signed in for or a coin nobody indexes takes
 * its own lines out of the report and nothing else.
 */
import { computeSignals } from '@pairlens/strategy-engine'
import { against, chartFacts } from './chart-facts'
import { stockBehind } from './kinds'
import { yearsFacts } from './price-figures'
import { baseOf } from './subject'

import type { InstrumentClass } from '@pairlens/shared/market-ref'
import type { LaunchpadToken } from '@pairlens/shared/instrument-types'
import type { WebSearchResult } from '@pairlens/shared/plugin-types'
import type { Tool, ToolSet } from 'ai'
import type { Timeframe } from '@pairlens/shared/types'
import type { AskInstrument } from './ask'
import type { FoundToken } from './report'
import type { ResearchSubject } from './subject'
import type { AssistantDeps } from '@/lib/assistant-core/tool-deps'
import type { CopilotCandle } from '@/lib/copilot/tool-deps'
import { buildDataTools } from '@/lib/assistant-core/data-tools'
import { buildNftTools } from '@/lib/assistant-core/nft-tools'
import { buildPredictionTools } from '@/lib/assistant-core/prediction-tools'
import { toCopilotDeps } from '@/lib/assistant-core/tool-deps'
import { fetchHistoryDepth } from '@/lib/indicators/fetch-depth'
import { buildContextTools } from '@/lib/copilot/context-tools'
import { buildMarketTools } from '@/lib/copilot/market-tools'
import { toOldestFirst } from '@/lib/copilot/tool-deps'
import { judgeCoin } from '@/lib/memecoins/verdict'

/** The report does not wait longer than this for any one of them. */
const READ_MS = 15_000
/** What one read may take up in the prompt. */
const FACT_CHARACTERS = 2_800
/** The fewest bars `computeSignals` has an opinion about. */
const SIGNAL_BARS = 39

export type Fact = { title: string; text: string }

/** A chart kept whole, because the report draws it. */
export type Chart = {
  pair: string
  frame: Timeframe
  candles: Array<CopilotCandle>
}

export type Evidence = {
  /** What people call it: BTC, NVDA, Pudgy Penguins, a question. */
  name: string
  facts: Array<Fact>
  /** Articles, which can be quoted like any page. */
  news: Array<WebSearchResult>
  /** The one a chart is read by first, the shortest last. */
  charts?: Array<Chart>
  /** Days of the last years, when something in the report looks that far back. */
  years?: Array<CopilotCandle>
  /** The day a company reports next, as midnight UTC of that date. */
  numbersAt?: number | null
  /** The outcomes of an event, the likeliest first. */
  outcomes?: Array<{ name: string; price: number }>
  /** The others of a group, or what something is compared with. */
  others?: Array<{ instrument: AskInstrument; candles: Array<CopilotCandle> }>
  /** Whom a group follows, day by day. */
  leader?: Array<CopilotCandle>
  /** What a search for coins came back with, and the words it was made with. */
  tokens?: Array<FoundToken>
  searched?: Array<string>
}

/** The assistant's own reads that a report may use. Nothing that acts. */
export function buildReadingTools(deps: AssistantDeps): ToolSet {
  const shared = toCopilotDeps(deps)
  return {
    ...buildMarketTools(shared),
    ...buildContextTools(shared),
    ...buildDataTools(deps),
    ...buildPredictionTools(deps),
    ...buildNftTools(deps),
  }
}

// ── Making a read small ──────────────────────────────────────────────

/** Six figures are more than any sentence about a market needs. */
const rounded = (value: number) =>
  Number.isInteger(value) ? value : Number(value.toPrecision(6))

/** Drops what is empty and cuts what is long, all the way down. */
function compact(value: unknown): unknown {
  if (typeof value === 'number')
    return Number.isFinite(value) ? rounded(value) : undefined
  if (typeof value === 'string')
    return value.length > 600 ? `${value.slice(0, 600)}…` : value || undefined
  if (Array.isArray(value)) {
    const kept = value.map(compact).filter((entry) => entry !== undefined)
    return kept.length > 0 ? kept : undefined
  }
  if (typeof value === 'object' && value !== null) {
    const kept = Object.entries(value).flatMap(([key, entry]) => {
      const small = compact(entry)
      return small === undefined ? [] : [[key, small] as const]
    })
    return kept.length > 0 ? Object.fromEntries(kept) : undefined
  }
  return value ?? undefined
}

/** One read as a few lines of a prompt. Null when there is nothing in it. */
export function factText(
  value: unknown,
  characters = FACT_CHARACTERS,
): string | null {
  const small = compact(value)
  if (small === undefined) return null
  const text = JSON.stringify(small)
  return text.length > characters
    ? `${text.slice(0, characters)}… (cut short)`
    : text
}

/** A tool says "there is none" in as many ways as there are reasons. */
export function isRefusal(answer: unknown): boolean {
  if (typeof answer !== 'object' || answer === null) return true
  const said = answer as Record<string, unknown>
  return (
    Boolean(said.error ?? said.unavailable ?? said.notFound ?? said.noPool) ||
    said.available === false ||
    said.covered === false
  )
}

export async function within<T>(read: Promise<T>): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      read,
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), READ_MS)
      }),
    ])
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

// ── What is read, per kind of instrument ─────────────────────────────

export type Read = {
  title: string
  tool: string
  input: Record<string, unknown>
  /** The part of the answer worth its room. All of it, left out. */
  keep?: (answer: any) => unknown
}

/** A year of days, and as many as the longest average needs. */
export const YEAR = 365
/** Five years of them: long enough for a few falls and every season. */
const YEARS = 5 * YEAR

/** How the bars are read: what a holder of this kind of thing looks at. */
const CHARTS: Record<InstrumentClass, ReadonlyArray<[Timeframe, number]>> = {
  spot: [
    ['1d', YEAR],
    ['1h', 200],
  ],
  perp: [
    ['1d', YEAR],
    ['1h', 200],
  ],
  dex: [
    ['1d', YEAR],
    ['1h', 200],
  ],
  stocks: [
    ['1d', YEAR],
    ['1h', 200],
  ],
  // Most of them have not lived for a day.
  memecoin: [
    ['1h', 200],
    ['5m', 200],
  ],
  prediction: [
    ['1d', 90],
    ['1h', 200],
  ],
  nft: [['1d', 90]],
}

/** The two venues whose forced sales somebody writes down. */
const LIQUIDATION_VENUES = ['binance-futures', 'bybit-futures']

const withoutLadder = ({
  bids: _bids,
  asks: _asks,
  target: _target,
  ...rest
}: Record<string, unknown>) => rest

const bookOf = (market: string, pair: string): Read => ({
  title: 'Order book, the 50 best prices on each side',
  tool: 'get_orderbook',
  input: { market, pair, depth: 50 },
  keep: withoutLadder,
})

const MACRO: Read = {
  title: 'US economic releases in the next 14 days',
  tool: 'get_economic_calendar',
  input: { days: 14 },
  keep: ({ entries }: { entries: Array<Record<string, unknown>> }) =>
    entries.filter(({ importance }) => importance === 'high').slice(0, 10),
}

const MOOD: Read = {
  title: 'Crypto Fear & Greed index, 0 to 100',
  tool: 'get_fear_greed',
  input: {},
}

/** The share that a coin or a perpetual stands for, when it does. */
const stockOf = (subject: ResearchSubject) =>
  subject.cls === 'spot' || subject.cls === 'perp'
    ? stockBehind(baseOf(subject), subject.cls)
    : null

function cryptoReads(subject: ResearchSubject): Array<Read> {
  const base = baseOf(subject)
  const { cls, id, market } = subject
  const stock = stockOf(subject)
  if (stock) return [bookOf(market, id), ...stockReads(stock)]
  const ownVenue = cls === 'perp' && LIQUIDATION_VENUES.includes(market)
  return [
    bookOf(market, id),
    {
      title: 'What it is, and its supply',
      tool: 'get_asset_overview',
      input: { symbol: base, assetClass: 'crypto' },
      keep: overviewOf,
    },
    {
      title: 'Funding and open interest of its perpetuals',
      tool: 'get_funding_rates',
      input: { bases: [base] },
      keep: ({
        venues,
      }: {
        venues: Array<{ venue: string; rates: Array<unknown> }>
      }) =>
        venues
          .filter(({ rates }) => rates.length > 0)
          .map(({ venue, rates }) => ({ venue, rates: rates.slice(0, 2) })),
    },
    {
      title: 'Forced liquidations of the last 72 hours, by price',
      tool: 'get_liquidation_clusters',
      input: {
        venue: ownVenue ? market : LIQUIDATION_VENUES[0],
        pair: ownVenue ? id : `${base}-USDT-USDT`,
        hours: 72,
      },
      keep: ({
        venue,
        completeness,
        totals,
        clusters,
      }: {
        venue: string
        completeness: string
        totals: unknown
        clusters: Array<{ totalNotionalUsd: number }>
      }) => ({
        venue,
        completeness,
        totals,
        largest: [...clusters]
          .sort((a, b) => b.totalNotionalUsd - a.totalNotionalUsd)
          .slice(0, 8),
      }),
    },
    MOOD,
    MACRO,
  ]
}

const stockReads = (symbol: string): Array<Read> => [
  {
    title: 'The company: size, margins, growth, valuation, next report',
    tool: 'get_company_fundamentals',
    input: { symbol },
    keep: ({ fundamentals, nextEarnings, note }) => ({
      fundamentals,
      nextEarnings,
      note,
    }),
  },
  {
    title: 'What insiders filed (Form 4)',
    tool: 'get_insider_activity',
    input: { symbol, limit: 10 },
    keep: ({ summary, transactions }) => ({ summary, transactions }),
  },
  {
    title: 'What it is',
    tool: 'get_asset_overview',
    input: { symbol, assetClass: 'stocks' },
    keep: overviewOf,
  },
  {
    title: 'The trading session',
    tool: 'get_market_session',
    input: {},
  },
  MACRO,
]

/** The profile without its pictures, its links and the raw answer. */
function overviewOf({ overview }: { overview: Record<string, unknown> }) {
  if (!overview) return null
  const {
    raw: _raw,
    urls: _urls,
    iconUrl: _icon,
    logoUrl: _logo,
    ...rest
  } = overview
  return rest
}

const READS: Record<
  InstrumentClass,
  (subject: ResearchSubject) => Array<Read>
> = {
  spot: cryptoReads,
  perp: cryptoReads,
  dex: ({ market, id }) => [
    {
      title: 'Its largest pool',
      tool: 'get_pool_stats',
      input: { market, pair: id },
    },
    MOOD,
  ],
  memecoin: ({ market, id }) => [
    {
      title: 'Its largest pool',
      tool: 'get_pool_stats',
      input: { market, pair: id },
    },
    MOOD,
  ],
  stocks: ({ id }) => stockReads(id),
  prediction: ({ market, leg }) => (leg ? [bookOf(market, leg)] : []),
  nft: ({ market, id }) => [
    {
      title: 'Listings and offers',
      tool: 'get_nft_book',
      input: { chain: market, contract: id, depth: 15 },
    },
  ],
}

/** What an asset is held up against, on the same venue. */
function benchmarkOf(subject: ResearchSubject): string | null {
  const { cls, id } = subject
  if (cls === 'stocks') return id === 'SPY' ? null : 'SPY'
  if ((cls !== 'spot' && cls !== 'perp') || stockOf(subject)) return null
  const [base, ...quote] = id.split('-')
  return base === 'BTC' ? null : ['BTC', ...quote].join('-')
}

// ── Reading it ───────────────────────────────────────────────────────

/** What a search can be told at once, before anything is read. */
export function knownName(subject: ResearchSubject): string | null {
  const { cls } = subject
  return cls === 'spot' || cls === 'perp' || cls === 'stocks'
    ? baseOf(subject)
    : null
}

/** What the world writes about it as: TSLA, where a venue lists TSLAX. */
export const writtenAs = (subject: ResearchSubject): string | null =>
  stockOf(subject) ?? knownName(subject)

/** The rest are named by an address or an id, so somebody has to be asked. */
export async function identify(
  deps: AssistantDeps,
  subject: ResearchSubject,
  ask: (read: Read) => Promise<unknown>,
): Promise<{
  name: string | null
  facts: Array<Fact>
  leg?: string
  outcomes?: Evidence['outcomes']
}> {
  const none = { name: null, facts: [] }
  const { cls, market, id } = subject
  const as = (title: string, value: unknown): Array<Fact> => {
    const text = factText(value)
    return text ? [{ title, text }] : []
  }

  if (cls === 'prediction') {
    const event = (await ask({
      title: '',
      tool: 'get_prediction_event',
      input: { venue: market, eventId: id, limit: 12 },
    })) as {
      title?: string
      runners?: Array<{ label?: string; yes?: number | null; pairKey?: string }>
      note?: string
    } | null
    if (!event?.title) return none
    const { note: _note, ...rest } = event
    return {
      name: event.title,
      facts: as(
        'The event: outcomes, prices from 0 to 1, how it settles',
        rest,
      ),
      leg: subject.leg ?? event.runners?.[0]?.pairKey,
      outcomes: (event.runners ?? []).flatMap(({ label, yes }) =>
        label && typeof yes === 'number' ? [{ name: label, price: yes }] : [],
      ),
    }
  }

  if (cls === 'nft') {
    const collection = (await ask({
      title: '',
      tool: 'get_nft_collection',
      input: { chain: market, contract: id },
    })) as { name?: string } | null
    return collection
      ? {
          name: collection.name ?? null,
          facts: as('The collection', collection),
        }
      : none
  }

  if (cls === 'dex' || cls === 'memecoin') {
    const coin = (await within(
      deps.pluginManager.execute(
        'market-data:launchpad',
        {
          action: 'token',
          address: baseOf(subject),
          market,
        },
        { market },
      ),
    )) as LaunchpadToken | null
    if (!coin?.symbol) return none
    const { iconUrl: _icon, decimals: _decimals, history, ...rest } = coin
    const { warnings, checks, missing, reason } = judgeCoin(coin)
    return {
      name:
        coin.name && coin.name !== coin.symbol
          ? `${coin.name} (${coin.symbol})`
          : coin.symbol,
      facts: [
        ...as('The token, shares of the supply from 0 to 1', {
          ...rest,
          fromHighPercent: history?.fromHighPercent,
        }),
        ...as(
          'Checks the terminal ran on it. Finding nothing is not the same as safe',
          { warnings, checks, notReported: missing, noAnswerBecause: reason },
        ),
      ],
    }
  }
  return none
}

/**
 * Bars of one instrument, as many as asked for. A venue hands out a few
 * hundred at a time, so a year of days takes two goes.
 */
export async function readBars(
  deps: Pick<AssistantDeps, 'getMarketData'>,
  market: string,
  pair: string,
  frame: Timeframe,
  count: number,
): Promise<Array<CopilotCandle>> {
  const history = deps.getMarketData()?.fetchHistory
  if (!history) return []
  const bars = await within(
    fetchHistoryDepth(
      (limit, endTs) => history(market, pair, frame, limit, endTs),
      count,
    ),
  )
  return bars ?? []
}

/** The same, from the venue itself or not at all. */
export async function readVenueBars(
  deps: Pick<AssistantDeps, 'getMarketData'>,
  market: string,
  pair: string,
  frame: Timeframe,
  count: number,
): Promise<Array<CopilotCandle>> {
  const probe = deps.getMarketData()?.probeVenueHistory
  if (!probe) return readBars(deps, market, pair, frame, count)
  const bars = await within(
    fetchHistoryDepth(
      async (limit, endTs) => probe(market, pair, frame, limit, { endTs }),
      count,
    ),
  )
  return bars ?? []
}

/** Which kinds have years behind them, and a venue that keeps them. */
const HAVE_YEARS: ReadonlySet<InstrumentClass> = new Set([
  'spot',
  'perp',
  'stocks',
])

/** The days of the last years of one instrument. Empty when nobody has them. */
export async function readYears(
  deps: Pick<AssistantDeps, 'getMarketData'>,
  { cls, market, id }: Pick<ResearchSubject, 'cls' | 'market' | 'id'>,
): Promise<Array<CopilotCandle>> {
  return HAVE_YEARS.has(cls) ? readBars(deps, market, id, '1d', YEARS) : []
}

export type GatherOptions = {
  /** Only what a chart shows: no figures, no calendar and no article. */
  pricesOnly?: boolean
  /** A look at the bars of four hours too. */
  fourHours?: boolean
  /** The years before this one too, week by week. */
  weeks?: boolean
  /** And day by day, for what looks back further than a chart does. */
  years?: boolean
  /** The chart it is read by first, before the rest is there. */
  onChart?: (candles: Array<CopilotCandle>) => void
  signal?: AbortSignal
}

/** What one of the assistant's own reads answers, or null. */
export async function readWith(
  tools: ToolSet,
  { tool, input }: Pick<Read, 'tool' | 'input'>,
  signal?: AbortSignal,
): Promise<unknown> {
  const execute = (tools[tool] as Tool<any, any> | undefined)?.execute
  if (!execute) return null
  const answer = await within(
    Promise.resolve(
      execute(input, {
        toolCallId: `research-${tool}`,
        messages: [],
        abortSignal: signal,
        context: undefined,
      }),
    ),
  )
  return isRefusal(answer) ? null : answer
}

/** As many weeks as most venues hand out in two goes: some six years. */
const WEEKS = 320

export async function gatherEvidence(
  deps: AssistantDeps,
  tools: ToolSet,
  given: ResearchSubject,
  {
    pricesOnly = false,
    fourHours = false,
    weeks = false,
    years = false,
    onChart,
    signal,
  }: GatherOptions = {},
): Promise<Evidence> {
  const ask = (read: Read) => readWith(tools, read, signal)

  const known = await identify(deps, given, ask)
  const subject = known.leg ? { ...given, leg: known.leg } : given
  const { cls, market, id } = subject
  const chartId = cls === 'prediction' ? subject.leg : id
  const bars = async (
    pair: string | undefined,
    frame: Timeframe,
    count: number,
  ) => (pair ? readBars(deps, market, pair, frame, count) : [])

  const [longest, ...shorter] = CHARTS[cls]
  const frames: Array<[Timeframe, number]> = [
    longest,
    ...(weeks ? [['1w', WEEKS] satisfies [Timeframe, number]] : []),
    ...shorter,
    ...(fourHours ? [['4h', 200] satisfies [Timeframe, number]] : []),
  ]
  const benchmark = benchmarkOf(subject)
  const symbol = writtenAs(subject)
  let numbersAt: number | null = null
  const [charts, standard, long, answers, articles] = await Promise.all([
    Promise.all(
      frames.map(async ([frame, count], i) => {
        const candles = await bars(chartId, frame, count)
        if (i === 0 && candles.length > 1) onChart?.(candles)
        return { pair: chartId ?? id, frame, candles }
      }),
    ),
    benchmark ? bars(benchmark, '1d', 200) : [],
    years ? readYears(deps, subject) : [],
    Promise.all(
      (pricesOnly ? [] : READS[cls](subject)).map(async (read) => {
        const answer = await ask(read)
        if (answer === null) return []
        numbersAt = reportDayOf(answer) ?? numbersAt
        const text = factText(read.keep ? read.keep(answer) : answer)
        return text ? [{ title: read.title, text }] : []
      }),
    ),
    symbol && !pricesOnly
      ? ask({
          title: '',
          tool: 'get_news',
          input: { symbol, limit: 8 },
        })
      : null,
  ])

  const facts: Array<Fact> = [...known.facts]
  const add = (title: string, value: unknown) => {
    const text = factText(value)
    if (text) facts.push({ title, text })
  }
  for (const { frame, candles } of charts)
    add(`Chart, ${frame} bars`, chartFacts(candles, frame))
  add('Its last years, in closes of a day', yearsFacts(long))
  const [{ candles: main }] = charts
  if (benchmark)
    add(`Against ${benchmark}, day by day`, against(main, standard))
  if (main.length >= SIGNAL_BARS && cls !== 'prediction' && cls !== 'nft')
    add(
      "The terminal's own signal on those bars",
      computeSignals(toOldestFirst(main)),
    )
  facts.push(...answers.flat())

  return {
    name: known.name ?? symbol ?? id,
    facts,
    news: newsPages(articles),
    charts: charts.filter(({ candles }) => candles.length > 1),
    years: long.length > 0 ? long : undefined,
    numbersAt,
    outcomes: known.outcomes,
  }
}

/** The day a company reports next, when the answer was about a company. */
function reportDayOf(answer: unknown): number | null {
  const { nextEarnings } = answer as {
    nextEarnings?: { reportDate?: string } | null
  }
  const at = Date.parse(`${nextEarnings?.reportDate ?? ''}T00:00:00Z`)
  return Number.isFinite(at) ? at : null
}

type Article = {
  title?: string
  url?: string
  source?: string
  timePublished?: string
  summary?: string
  sentiment?: string
}

/** The articles in an answer of `get_news`, as pages. */
export function newsPages(answer: unknown): Array<WebSearchResult> {
  const articles = (answer as { articles?: Array<Article> } | null)?.articles
  return (articles ?? []).flatMap(
    ({ title, url, source, timePublished, summary, sentiment }) =>
      url && /^https?:\/\//.test(url)
        ? [
            {
              url,
              title: title || url,
              excerpt: [source, sentiment && `sentiment: ${sentiment}`, summary]
                .filter(Boolean)
                .join('. '),
              publishDate: timePublished ?? null,
            },
          ]
        : [],
  )
}
