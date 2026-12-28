// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the terminal reads for an ask, whatever it is about.
 *
 * One instrument has its own list of reads (evidence.ts). A group is the same
 * few figures of each of its members, and a topic is a search: which coins
 * have the word in their name, which collections do.
 */
import {
  YEAR,
  buildReadingTools,
  factText,
  gatherEvidence,
  readBars,
  readWith,
  within,
} from './evidence'
import { deepestFall, followsAs, movedSince, tradedADay } from './group-facts'
import { RECIPES, partsOf } from './ask'
import type { NftCollectionsResult } from '@pairlens/shared/nft-types'
import type { LaunchpadToken } from '@pairlens/shared/instrument-types'
import type { ToolSet } from 'ai'
import type { AskInstrument, ResearchAsk } from './ask'
import type { Evidence, Fact } from './evidence'
import type { SeenBars } from './live-line'
import type { FoundToken } from './report'
import type { AssistantDeps } from '@/lib/assistant-core/tool-deps'

/** More than this is a market, and nobody reads a report about a market. */
const MOST_MEMBERS = 30
/** Asked of the venue at the same time. */
const AT_ONCE = 5
const MOST_TOKENS = 60
const DAY = 86_400_000

export async function gatherFor(
  deps: AssistantDeps,
  ask: ResearchAsk,
  {
    signal,
    onBars,
  }: { signal?: AbortSignal; onBars?: (bars: SeenBars) => void } = {},
): Promise<{ evidence: Evidence; tools: ToolSet }> {
  const tools = buildReadingTools(deps)
  const { about } = ask
  if (about.kind === 'topic')
    return { evidence: await topicEvidence(deps, about.words, ask), tools }
  if (about.kind === 'group') {
    const [evidence, calendar] = await Promise.all([
      groupEvidence(deps, about.name, about.members, onBars),
      ask.question === 'reports'
        ? reportDays(tools, about.members, signal)
        : null,
    ])
    return {
      evidence: calendar
        ? {
            ...evidence,
            facts: [calendar.fact, ...evidence.facts],
            numbersAt: calendar.first,
          }
        : evidence,
      tools,
    }
  }
  const [own, others] = await Promise.all([
    gatherEvidence(deps, tools, about.ref, {
      pricesOnly: RECIPES[ask.question].chartOnly,
      fourHours: partsOf(ask).includes('fourHours'),
      weeks: ask.question === 'history' || ask.question === 'peg',
      years: ask.question === 'history' || ask.question === 'risks',
      onChart: (candles) => onBars?.({ name: about.name, own: true, candles }),
      signal,
    }),
    ask.others?.length
      ? groupEvidence(deps, about.name, ask.others, onBars)
      : undefined,
  ])
  return {
    evidence: {
      ...own,
      facts: [...own.facts, ...(others?.facts ?? [])],
      others: others?.others,
    },
    tools,
  }
}

// ── Several at once ──────────────────────────────────────────────────

async function inTurns<T, TAnswer>(
  items: ReadonlyArray<T>,
  read: (item: T) => Promise<TAnswer>,
): Promise<Array<TAnswer>> {
  const answers: Array<TAnswer> = []
  for (let i = 0; i < items.length; i += AT_ONCE)
    answers.push(...(await Promise.all(items.slice(i, i + AT_ONCE).map(read))))
  return answers
}

/** Whom the others follow, on the venue of one of them. */
function leaderOf({ ref }: AskInstrument): string | null {
  if (ref.cls === 'stocks') return 'SPY'
  if (ref.cls !== 'spot' && ref.cls !== 'perp') return null
  return ['BTC', ...ref.id.split('-').slice(1)].join('-')
}

const day = (at: number) => new Date(at).toISOString().slice(0, 10)

async function groupEvidence(
  deps: AssistantDeps,
  name: string,
  members: ReadonlyArray<AskInstrument>,
  onBars?: (bars: SeenBars) => void,
): Promise<Evidence> {
  const read = members
    .slice(0, MOST_MEMBERS)
    // What has bars of its own. A collection's floor does not.
    .filter(({ ref }) => ref.cls !== 'nft' && ref.cls !== 'prediction')
  const others = (
    await inTurns(read, async (instrument) => {
      const candles = await readBars(
        deps,
        instrument.ref.market,
        instrument.ref.id,
        '1d',
        YEAR,
      )
      if (candles.length > 1) onBars?.({ name: instrument.name, candles })
      return { instrument, candles }
    })
  ).filter(({ candles }) => candles.length > 1)

  const [first] = others
  const leader = first && leaderOf(first.instrument)
  const led = leader
    ? await readBars(deps, first.instrument.ref.market, leader, '1d', 200)
    : []

  const facts: Array<Fact> = []
  const text = factText(
    others.map(({ instrument, candles }) => {
      const now = Math.max(...candles.map(({ ts }) => ts))
      const fall = deepestFall(candles)
      const traded = tradedADay(candles)
      return {
        name: instrument.name,
        last: candles.find(({ ts }) => ts === now)?.close,
        percent7Days: movedSince(candles, now - 7 * DAY),
        percent30Days: movedSince(candles, now - 30 * DAY),
        percent90Days: movedSince(candles, now - 90 * DAY),
        percentYear: movedSince(candles, now - 364 * DAY),
        fall: fall && {
          from: day(fall.from.at),
          to: day(fall.to.at),
          percent: fall.fell,
          wonBackPercent: fall.wonBack * 100,
        },
        tradedADay: traded?.now,
        tradedADayTheMonthBefore: traded?.before,
        [`follows${leader?.split('-')[0] ?? ''}`]: followsAs(candles, led),
      }
    }),
    9_000,
  )
  if (text)
    facts.push({
      title:
        'Each of them: moves in percent, the deepest fall of the last 90 days and how much of it came back, what trades in a day, and how closely it follows the leader (1 is step by step)',
      text,
    })
  return { name, facts, news: [], others, leader: led }
}

/** When each company of a group reports. The first one ends the answer. */
async function reportDays(
  tools: ToolSet,
  members: ReadonlyArray<AskInstrument>,
  signal?: AbortSignal,
): Promise<{ fact: Fact; first: number | null } | null> {
  const answer = (await readWith(
    tools,
    {
      tool: 'get_earnings_calendar',
      input: {
        days: 92,
        symbols: members.slice(0, 25).map(({ ref }) => ref.id),
      },
    },
    signal,
  )) as { entries?: Array<{ reportDate: string }> } | null
  const text = factText(answer?.entries, 6_000)
  if (!answer?.entries || !text) return null
  const days = answer.entries
    .map(({ reportDate }) => Date.parse(`${reportDate}T00:00:00Z`))
    .filter(Number.isFinite)
  return {
    fact: { title: 'When each of them reports next', text },
    first: days.length > 0 ? Math.min(...days) : null,
  }
}

// ── By a word ────────────────────────────────────────────────────────

export function foundToken(token: LaunchpadToken): FoundToken {
  const { h24 } = token.flow
  const since = Date.parse(token.createdAt ?? '')
  return {
    chain: token.chain,
    address: token.address,
    symbol: token.symbol,
    name: token.name,
    iconUrl: token.iconUrl ?? undefined,
    poolUsd: token.liquidityUsd ?? 0,
    worthUsd: token.marketCapUsd ?? token.fdvUsd,
    tradesDay: (h24?.buys ?? 0) + (h24?.sells ?? 0),
    since: Number.isFinite(since) ? since : null,
  }
}

export const tokenId = ({
  chain,
  address,
}: Pick<FoundToken, 'chain' | 'address'>) => `${chain}:${address}`

/** Every coin with the word in its name, on every chain that is indexed. */
export async function searchTokens(
  deps: Pick<AssistantDeps, 'pluginManager'>,
  word: string,
): Promise<Array<FoundToken>> {
  const found = (await within(
    deps.pluginManager.execute(
      'market-data:launchpad',
      {
        action: 'search',
        query: word,
      },
      { market: null },
    ),
  )) as Array<LaunchpadToken> | null
  return (found ?? []).map(foundToken)
}

/** Adds what is new, deepest pool first. */
export function addTokens(
  known: ReadonlyArray<FoundToken>,
  more: ReadonlyArray<FoundToken>,
): Array<FoundToken> {
  const all = new Map(
    [...known, ...more].map((token) => [tokenId(token), token]),
  )
  return [...all.values()]
    .sort((a, b) => b.poolUsd - a.poolUsd)
    .slice(0, MOST_TOKENS)
}

/** The words to try: what was typed between commas, and one of each when it was several. */
export function wordsToTry(typed: string): Array<string> {
  const words = typed
    .toLowerCase()
    .split(',')
    .map((word) => word.trim())
    .filter(Boolean)
    .flatMap((word) => [word.replace(/(?<=[a-z]{3})s$/, ''), word])
  return [...new Set(words)].slice(0, 8)
}

/** The chains whose collections somebody ranks. */
const NFT_CHAINS = ['ethereum', 'base', 'solana']

async function searchCollections(
  { pluginManager }: AssistantDeps,
  words: ReadonlyArray<string>,
): Promise<Array<Record<string, unknown>>> {
  const lists = await Promise.all(
    NFT_CHAINS.map((market) =>
      within(
        pluginManager.execute(
          'market-data:nft',
          {
            action: 'collections',
            market,
            sort: 'volume24h',
            limit: 50,
          },
          { market },
        ) as Promise<NftCollectionsResult | null>,
      ),
    ),
  )
  return lists
    .flatMap((list) => list?.collections ?? [])
    .filter(({ name, description }) =>
      words.some((word) =>
        `${name} ${description ?? ''}`.toLowerCase().includes(word),
      ),
    )
    .slice(0, 20)
    .map((collection) => ({
      name: collection.name,
      chain: collection.chain,
      contract: collection.contract,
      currency: collection.priceCurrency,
      cheapest: collection.floorPrice,
      cheapestUsd: collection.floorPriceUsd,
      salesADay: collection.sales24h,
      pieces: collection.totalSupply,
      owners: collection.ownerCount,
    }))
}

async function topicEvidence(
  deps: AssistantDeps,
  typed: string,
  { question }: ResearchAsk,
): Promise<Evidence> {
  const words = wordsToTry(typed)
  const facts: Array<Fact> = []
  let tokens: Array<FoundToken> | undefined
  if (question === 'coins') {
    tokens = []
    for (const word of words)
      tokens = addTokens(tokens, await searchTokens(deps, word))
  }
  if (question === 'nfts') {
    const text = factText(await searchCollections(deps, words), 6_000)
    if (text)
      facts.push({ title: 'NFT collections with the word in them', text })
  }
  return {
    name: typed,
    facts,
    news: [],
    tokens,
    searched: tokens ? words : undefined,
  }
}

/** The coins that were found, as lines of a prompt. */
export function tokensText(tokens: ReadonlyArray<FoundToken>): string {
  return tokens
    .map(
      (token) =>
        `- ${tokenId(token)} | ${token.symbol} | ${token.name} | in its pools $${Math.round(token.poolUsd)} | all of them cost ${token.worthUsd === null ? 'unknown' : `$${Math.round(token.worthUsd)}`} | ${token.tradesDay} trades in a day | since ${token.since === null ? 'unknown' : day(token.since)}`,
    )
    .join('\n')
}
