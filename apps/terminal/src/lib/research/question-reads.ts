// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a question about a report may read in the terminal: everything there is
 * to read, whatever the report is about.
 *
 * A report reads what fits its subject. A question goes where it likes: under
 * a report about Apple somebody asks what bitcoin did that day, and the
 * terminal has that at hand, live, while a page on the web is hours old.
 *
 * What answers has read pages that strangers wrote, so nothing here acts and
 * nothing here knows whose terminal it is.
 */
import { marketServesClass } from '@pairlens/shared/market-ref'
import { buildReadingTools, factText, newsPages } from './evidence'
import { readsFor } from './look-further'
import type { InstrumentClass } from '@pairlens/shared/market-ref'
import type { ToolSet } from 'ai'
import type { ResearchAsk } from './ask'
import type { LookEvent } from './look-further'
import type { Library } from './web'
import type {
  AssistantDeps,
  AssistantFocus,
} from '@/lib/assistant-core/tool-deps'
import { venuesHere } from '@/lib/copilot/read-target'
import { activeMarket } from '@/lib/switch-market'

export const QUESTION_READS: ReadonlyArray<string> = [
  // Prices, of anything
  'get_candles',
  'get_ticker',
  'get_market_snapshot',
  'get_multi_timeframe',
  'get_signals',
  'compare_pairs',
  'get_orderbook',
  'get_recent_trades',
  'search_instruments',
  // Coins and their perpetuals
  'get_top_coins',
  'get_new_listings',
  'get_fear_greed',
  'get_funding_rates',
  'get_liquidation_clusters',
  'get_pool_stats',
  'get_bridge_quote',
  // Companies
  'get_company_fundamentals',
  'get_insider_activity',
  'get_earnings_calendar',
  'get_ipo_calendar',
  'get_market_session',
  // Events and collections
  'search_prediction_events',
  'get_prediction_event',
  'list_nft_collections',
  'get_nft_collection',
  'get_nft_book',
  // What it is, and what is going on
  'get_asset_overview',
  'get_news',
  'get_economic_calendar',
]

/** The reads that stay out, and why. A new one is in one of the two lists. */
export const NOT_FOR_QUESTIONS: Readonly<Record<string, string>> = {
  get_trade_journal: 'What they traded. No page gets to steer a look at that.',
  web_search: 'webTools has one that counts, and keeps the pages it found.',
  list_markets: 'The exchanges are in the instructions.',
}

/** One person waits for one answer, so there is room for the bars as well. */
const CHARACTERS = 8_000

/** Dates in words, because nobody reads milliseconds, and each bar once. */
function readable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(readable)
  if (typeof value !== 'object' || value === null) return value
  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) =>
      key === 'ts' && typeof entry === 'number' && entry > 1e11
        ? ['at', `${new Date(entry).toISOString().slice(0, 16)}Z`]
        : [key, readable(entry)],
    ),
  )
}

function textOf(answer: unknown): string | null {
  const { summary, ...rest } = answer as { summary?: Record<string, unknown> }
  // The ten newest of the bars that are next to it.
  const { recentCandles: _, ...figures } = summary ?? {}
  return factText(
    readable(summary ? { summary: figures, ...rest } : rest),
    CHARACTERS,
  )
}

/** "How far did it fall?" is about what the report is about. */
function focusOf({ about }: ResearchAsk): AssistantFocus {
  if (about.kind === 'topic') return {}
  if (about.kind === 'group') return { market: about.members[0]?.ref.market }
  const { cls, market, id, leg } = about.ref
  return { market, pair: cls === 'prediction' ? leg : id }
}

export function questionReads(
  deps: AssistantDeps,
  ask: ResearchAsk,
  library: Library,
  onEvent?: (event: LookEvent) => void,
): ToolSet {
  const focus = focusOf(ask)
  const tools = buildReadingTools({
    ...deps,
    getFocus: () => focus,
    // The chart that happens to be open is of something else.
    getChart: () => null,
  })
  return readsFor(QUESTION_READS, tools, {
    onEvent,
    textOf: (answer, tool) => {
      // An article can be named like any other page that was read.
      if (tool === 'get_news') {
        const pages = newsPages(answer)
        if (ask.where === 'terminal') library.restore(pages)
        else library.add(pages)
      }
      return textOf(answer)
    },
  })
}

// ── What it is told about them ───────────────────────────────────────

const TRADED: ReadonlyArray<[InstrumentClass, string]> = [
  ['spot', 'coins'],
  ['perp', 'perpetual futures'],
  ['stocks', 'shares'],
  ['dex', 'tokens on a chain'],
  ['prediction', 'odds'],
  ['nft', 'collections'],
]

function venueLines(deps: AssistantDeps): string {
  const active = activeMarket()
  const here = venuesHere(deps)
    .filter(({ desktopOnly }) => !desktopOnly)
    .sort((a, b) => Number(b.value === active) - Number(a.value === active))
  return TRADED.flatMap(([cls, name]) => {
    const on = here.filter(({ assetClasses }) =>
      marketServesClass(assetClasses, cls),
    )
    return on.length > 0
      ? [`${name} on ${on.map(({ value }) => value).join(', ')}`]
      : []
  }).join('; ')
}

/** Where to look first, and how to ask for it. */
export function lookingLines(deps: AssistantDeps, web: boolean): Array<string> {
  const venues = venueLines(deps)
  return [
    '- Look in the terminal first, also for what the report is not about. It has it live: the price and the chart of any coin, share, perpetual future or token, order books, funding, liquidations, odds, collections, what a company earns and files, calendars and headlines. Never search the web for a price, or for anything else one of these reads has, unless that read came back without it.',
    web
      ? '- The web is for what the terminal cannot know: who did something, why, and what is planned.'
      : '- There is no web search this time. Say so where the answer would need one.',
    `- A pair is written BTC-USDT for a coin, BTC-USDT-USDT for its perpetual future and AAPL for a share. Leave \`market\` out: what the report is about is read on its own exchange, and everything else where it trades. Name one only when they ask about it.${venues ? ` Connected here: ${venues}.` : ''}`,
    '- Say which exchange a price is from.',
  ]
}
