// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What somebody can ask the research desk for.
 *
 * An ask is two things: what it is about, and what they want to know about it.
 * The second depends on the first, since nobody reads the suppliers of a coin,
 * so every kind of subject has its own few questions. Each question decides
 * what is read, which shape the report takes and how long its answer holds.
 *
 * Nothing here is a sentence. An ask is kept with its report for weeks and is
 * read back in whatever language the terminal is in by then.
 */
import { formatMarketRef } from '@pairlens/shared/market-ref'
import { coinKind, isFund, stockBehind } from './kinds'
import { baseOf } from './subject'
import type { MarketRef } from '@pairlens/shared/market-ref'
import type { CoinKind } from './kinds'
import type { ResearchSubject } from './subject'

/** One thing that trades, with the name people know it by. */
export type AskInstrument = {
  ref: ResearchSubject
  name: string
  iconUrl?: string
}

export type AskAbout =
  | ({ kind: 'one' } & AskInstrument)
  /** A list, a sector, whatever somebody put side by side. */
  | { kind: 'group'; name: string; members: Array<AskInstrument> }
  /** Words that name no instrument: a topic, or a whole question. */
  | { kind: 'topic'; words: string }

/** The kinds of subject that have questions of their own. */
export type AskKind =
  | CoinKind
  | 'company'
  | 'fund'
  /** On a chain, by its address. */
  | 'token'
  | 'memecoin'
  | 'nft'
  | 'event'
  | 'group'
  | 'topic'

export type AskQuestion =
  // A company
  | 'understand'
  | 'around'
  | 'expect'
  | 'worth'
  // A fund
  | 'inside'
  // Anything with a price
  | 'chart'
  | 'why'
  | 'compare'
  | 'flows'
  | 'history'
  | 'ahead'
  | 'risks'
  | 'crowd'
  // A coin, a token
  | 'uses'
  | 'earns'
  | 'supply'
  | 'backing'
  | 'peg'
  | 'holders'
  | 'talk'
  // An NFT collection
  | 'story'
  | 'traits'
  | 'owners'
  // An event
  | 'odds'
  | 'settles'
  | 'changes'
  // A group
  | 'recovered'
  | 'traded'
  | 'common'
  | 'reports'
  // A topic
  | 'explain'
  | 'companies'
  | 'coins'
  | 'nfts'
  /** In their own words. */
  | 'own'

/** Where it may read. */
export type AskWhere = 'everywhere' | 'official' | 'sites' | 'terminal'

export type ResearchAsk = {
  about: AskAbout
  question: AskQuestion
  /** What they typed, when they typed something. */
  words?: string
  /**
   * What goes in: ids of the question's parts, and anything the user added in
   * their own words. Left out: what the question brings by itself.
   */
  parts?: Array<string>
  /** Only with `question: 'compare'`: what to hold it up against. */
  others?: Array<AskInstrument>
  where: AskWhere
  /** Only with `where: 'sites'`. */
  sites?: Array<string>
}

export type AskPart = { id: string; on: boolean }

type Recipe = {
  parts: ReadonlyArray<AskPart>
  /** How many days the answer holds when nothing ends it sooner. */
  days: number
  /** Prices and volume are all it needs. */
  chartOnly?: boolean
}

const parts = (on: string, off = ''): Array<AskPart> => [
  ...on.split(' ').map((id) => ({ id, on: true })),
  ...(off ? off.split(' ').map((id) => ({ id, on: false })) : []),
]

const MONTH = 30
const FORTNIGHT = 14
const WEEK = 7

export const RECIPES: Record<AskQuestion, Recipe> = {
  understand: {
    parts: parts('sells earns buyers costs leads itsChart', 'owes'),
    days: MONTH,
  },
  around: {
    parts: parts('payers suppliers moved tradable', 'rivals shareholders'),
    days: MONTH,
  },
  expect: {
    parts: parts('ownForecast forecasts lastTimes surprise', 'customers'),
    days: MONTH,
  },
  chart: {
    parts: parts('trend averages volume breaks range', 'fourHours'),
    days: FORTNIGHT,
    chartOnly: true,
  },
  why: {
    parts: parts('itsChart news funds network sellers', 'holders'),
    days: MONTH,
  },
  compare: { parts: parts('rivals moved size strengths'), days: MONTH },
  worth: {
    parts: parts('multiples itsPast rivals growing', 'forecasts'),
    days: MONTH,
  },
  inside: { parts: parts('holds fees itsChart', 'rivals'), days: MONTH },
  flows: {
    parts: parts('inOut bigHolders sellers sinceWhen', 'borrowed'),
    days: WEEK,
  },
  history: {
    parts: parts('lastTimes howFar howLong different', 'itsChart'),
    days: MONTH,
  },
  ahead: { parts: parts('dates upgrades rulings', 'news'), days: MONTH },
  risks: {
    parts: parts('wrong happened rulings sellable', 'leads'),
    days: MONTH,
  },
  crowd: { parts: parts('funding openBets forced turns'), days: WEEK },
  uses: {
    parts: parts('whatFor whoUses growing rivals', 'leads'),
    days: MONTH,
  },
  supply: {
    parts: parts('howMuch toCome whoGets dates', 'burned'),
    days: MONTH,
  },
  backing: {
    parts: parts('reserves checkedBy getBack issuer', 'rulings'),
    days: MONTH,
  },
  peg: { parts: parts('slips howFar whyThen sellable'), days: MONTH },
  earns: {
    parts: parts('makes whoPays whoGets sinceWhen', 'rivals'),
    days: MONTH,
  },
  holders: {
    parts: parts('biggest creator sellable checks', 'talk'),
    days: WEEK,
  },
  talk: { parts: parts('news posts sinceWhen', 'itsChart'), days: WEEK },
  story: {
    parts: parts('makers happened floor itsCoin', 'perks'),
    days: MONTH,
  },
  traits: { parts: parts('everyTrait soldLately rose'), days: MONTH },
  owners: { parts: parts('howMany biggest buyers sellers'), days: MONTH },
  odds: { parts: parts('casefor caseagainst rules otherMarkets'), days: WEEK },
  settles: { parts: parts('rules date gaps'), days: MONTH },
  changes: { parts: parts('dates news otherMarkets'), days: WEEK },
  recovered: {
    parts: parts('fell wonBack whyFirst whyLast', 'traded'),
    days: MONTH,
  },
  traded: { parts: parts('today before', 'where'), days: MONTH },
  common: { parts: parts('followers loners sinceWhen'), days: MONTH },
  reports: { parts: parts('dates forecasts lastTimes surprise'), days: MONTH },
  explain: {
    parts: parts('whatItIs whoEarns moves dates', 'news'),
    days: MONTH,
  },
  companies: {
    parts: parts('howExposed moved tradable', 'customers'),
    days: MONTH,
  },
  coins: { parts: parts('pool trades sinceWhen fakes', 'creator'), days: WEEK },
  nfts: { parts: parts('floor sales makers'), days: MONTH },
  own: { parts: [], days: MONTH },
}

/** Few enough to be read at a glance, and the first is the likeliest. */
const QUESTIONS: Record<AskKind, ReadonlyArray<AskQuestion>> = {
  company: [
    'understand',
    'why',
    'worth',
    'expect',
    'around',
    'chart',
    'compare',
  ],
  fund: ['inside', 'why', 'flows', 'chart', 'compare'],
  money: ['why', 'flows', 'history', 'ahead', 'chart', 'compare'],
  network: ['why', 'uses', 'supply', 'ahead', 'chart', 'compare'],
  project: ['why', 'earns', 'supply', 'risks', 'chart', 'compare'],
  coin: ['uses', 'why', 'supply', 'risks', 'chart', 'compare'],
  stable: ['backing', 'peg', 'uses', 'risks', 'compare'],
  metal: ['backing', 'why', 'chart', 'compare'],
  meme: ['why', 'talk', 'holders', 'history', 'chart', 'compare'],
  macro: ['why', 'ahead', 'history', 'chart', 'compare'],
  token: ['holders', 'uses', 'why', 'talk', 'chart'],
  memecoin: ['holders', 'talk', 'why', 'chart'],
  nft: ['story', 'why', 'traits', 'owners', 'compare'],
  event: ['odds', 'changes', 'settles'],
  group: ['recovered', 'traded', 'common'],
  topic: ['explain', 'companies', 'coins', 'nfts', 'talk'],
}

export function kindOf(about: AskAbout): AskKind {
  if (about.kind !== 'one') return about.kind
  const { ref, name } = about
  switch (ref.cls) {
    case 'stocks':
      return isFund(ref.id, name) ? 'fund' : 'company'
    // On a chain anybody can call theirs USDC, so the name settles nothing.
    case 'dex':
      return 'token'
    case 'memecoin':
      return 'memecoin'
    case 'prediction':
      return 'event'
    case 'nft':
      return 'nft'
    default: {
      const stock = stockBehind(baseOf(ref), ref.cls)
      if (stock) return isFund(stock) ? 'fund' : 'company'
      return coinKind(baseOf(ref))
    }
  }
}

const allCompanies = (members: ReadonlyArray<AskInstrument>) =>
  members.every((member) => kindOf({ kind: 'one', ...member }) === 'company')

export function questionsFor(about: AskAbout): ReadonlyArray<AskQuestion> {
  const [first, ...rest] = QUESTIONS[kindOf(about)]
  // A perpetual has everybody's bets on show, and they are why it is traded.
  if (about.kind === 'one' && about.ref.cls === 'perp')
    return [first, 'crowd', ...rest]
  if (about.kind === 'group' && allCompanies(about.members))
    return [first, 'reports', ...rest]
  return [first, ...rest]
}

/** Only these have one. "Why does it move?" is asked of all of them. */
const ONLY: Partial<Record<string, ReadonlyArray<AskKind>>> = {
  funds: ['money', 'network', 'project', 'coin', 'metal', 'meme', 'macro'],
  network: ['money', 'network', 'project', 'coin', 'token', 'memecoin'],
  upgrades: ['money', 'network', 'project', 'coin', 'token'],
}

/** What can go into the answer to one question about this one thing. */
export function partsFor({
  about,
  question,
}: Pick<ResearchAsk, 'about' | 'question'>): ReadonlyArray<AskPart> {
  const kind = kindOf(about)
  return RECIPES[question].parts.filter(
    ({ id }) => ONLY[id]?.includes(kind) ?? true,
  )
}

export function isAskQuestion(value: unknown): value is AskQuestion {
  return typeof value === 'string' && value in RECIPES
}

/** What goes in: what they chose, or what the question brings by itself. */
export function partsOf(ask: ResearchAsk): Array<string> {
  return (
    ask.parts ??
    partsFor(ask)
      .filter(({ on }) => on)
      .map(({ id }) => id)
  )
}

/** It reads prices and nothing that somebody wrote. */
export function readsPricesOnly({ question, where }: ResearchAsk): boolean {
  return where === 'terminal' || Boolean(RECIPES[question].chartOnly)
}

/** Words that differ in nothing but how they were typed. */
function sameWords(words: string): string {
  return words
    .toLocaleLowerCase('en')
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

/**
 * One name per thing, whoever lists it: SOL on OKX and SOL on Kraken are the
 * same coin to somebody who wants to know why it fell.
 */
function subjectKey(about: AskAbout): string {
  if (about.kind === 'topic') return `topic:${sameWords(about.words)}`
  if (about.kind === 'group')
    return `group:${about.members
      .map(({ ref }) => refKey(ref))
      .sort()
      .join(',')}`
  return refKey(about.ref)
}

function refKey(ref: MarketRef): string {
  if (ref.cls === 'spot' || ref.cls === 'perp') return `coin:${baseOf(ref)}`
  if (ref.cls === 'stocks') return `stocks:${ref.id}`
  // The same token, whichever of the two desks it was opened on.
  if (ref.cls === 'memecoin') return refKey({ ...ref, cls: 'dex' })
  if (ref.cls === 'dex') return `dex:${ref.market}:${baseOf(ref)}`
  return formatMarketRef(ref)
}

/**
 * What makes two asks the same one. What goes in and where it reads do not
 * count: whoever asks again wants the answer, and the one that is there says
 * what it was made of.
 */
export function askKey({
  about,
  question,
  words,
  others = [],
}: ResearchAsk): string {
  const typed = sameWords(words ?? '')
  return [
    subjectKey(about),
    question,
    ...(typed ? [typed] : []),
    ...(others.length > 0
      ? [
          others
            .map(({ ref }) => refKey(ref))
            .sort()
            .join(','),
        ]
      : []),
  ].join('|')
}

/** A question of its own, as opposed to a name for something. */
export function isWholeQuestion(typed: string): boolean {
  const words = typed.trim()
  return /[?？؟]\s*$/.test(words) || words.split(/\s+/).length > 5
}
