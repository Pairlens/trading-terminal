// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Which drawings fit which question.
 *
 * A report about the chart of a coin has no use for what a company sells, and
 * a model that is offered everything uses everything. So the writer is shown
 * a handful per question, the ones that answer it best first, and of those
 * only what there is something to draw with.
 */
import { kindOf } from './ask'
import type { AskQuestion, ResearchAsk } from './ask'
import type { Evidence } from './evidence'
import type { BlockKind } from './report'

export const SHAPES: Record<AskQuestion, ReadonlyArray<BlockKind>> = {
  understand: [
    'series',
    'bars',
    'split',
    'bridge',
    'line',
    'claims',
    'facts',
    'quotes',
  ],
  around: ['flow', 'moves', 'versus', 'claims'],
  expect: ['ranges', 'after', 'bars', 'claims', 'quotes', 'line', 'facts'],
  chart: ['chart', 'claims', 'profile', 'swings', 'falls'],
  why: ['chart', 'claims', 'timeline', 'versus', 'quotes'],
  compare: ['table', 'versus', 'dots', 'series', 'moves', 'claims'],
  worth: ['table', 'dots', 'series', 'bars', 'claims', 'facts'],
  inside: ['tiles', 'split', 'facts', 'versus', 'moves', 'claims'],
  flows: ['series', 'bars', 'claims', 'facts', 'line', 'quotes'],
  history: ['falls', 'after', 'months', 'line', 'table', 'claims', 'timeline'],
  ahead: ['timeline', 'cases', 'after', 'claims'],
  risks: ['claims', 'falls', 'cases', 'timeline', 'swings', 'facts'],
  crowd: ['facts', 'series', 'claims', 'bars', 'after', 'chart'],
  uses: ['series', 'facts', 'bars', 'claims', 'table'],
  supply: ['split', 'series', 'bars', 'timeline', 'facts', 'claims'],
  backing: ['split', 'facts', 'claims', 'timeline'],
  peg: ['line', 'timeline', 'facts', 'claims'],
  earns: ['split', 'series', 'bars', 'bridge', 'claims', 'facts'],
  holders: ['facts', 'split', 'claims'],
  talk: ['timeline', 'quotes', 'claims', 'series', 'facts'],
  story: ['story', 'timeline', 'quotes', 'facts'],
  traits: ['table', 'claims', 'facts'],
  owners: ['facts', 'split', 'claims'],
  odds: ['odds', 'claims', 'cases'],
  settles: ['timeline', 'facts', 'text'],
  changes: ['timeline', 'cases', 'claims'],
  recovered: ['rank', 'versus', 'claims'],
  traded: ['rank', 'claims'],
  common: ['matrix', 'versus', 'rank', 'claims'],
  reports: ['table', 'ranges', 'timeline', 'claims'],
  explain: ['text', 'claims', 'timeline', 'series', 'facts', 'quotes'],
  companies: ['table', 'versus', 'moves', 'dots', 'claims'],
  coins: ['finds', 'claims'],
  nfts: ['table', 'claims'],
  own: [
    'claims',
    'text',
    'facts',
    'series',
    'bars',
    'split',
    'table',
    'timeline',
    'chart',
    'line',
    'versus',
    'falls',
    'months',
    'after',
    'swings',
    'dots',
    'bridge',
    'quotes',
    'cases',
  ],
}

/**
 * What an answer may draw. A question goes anywhere, so nothing depends on
 * what the report is about. Left out are the words, which an answer has of its
 * own, and the two that need a whole group or a search behind them.
 */
export const IN_AN_ANSWER: ReadonlyArray<BlockKind> = [
  'facts',
  'series',
  'bars',
  'split',
  'table',
  'timeline',
  'claims',
  'line',
  'versus',
  'moves',
  'falls',
  'months',
  'after',
  'swings',
  'profile',
  'matrix',
  'dots',
  'bridge',
  'ranges',
  'flow',
  'tiles',
  'story',
  'quotes',
  'cases',
  'chart',
  'odds',
]

/** What years of days are read for, when a report has one of them in it. */
export const FROM_YEARS: ReadonlySet<BlockKind> = new Set([
  'months',
  'falls',
  'after',
])

/** What is drawn from the days of the one it is about. */
const FROM_DAYS: ReadonlySet<BlockKind> = new Set([
  ...FROM_YEARS,
  'line',
  'swings',
  'profile',
])

/** What needs a second one with a price here. */
const NEEDS_OTHERS: ReadonlySet<BlockKind> = new Set([
  'versus',
  'moves',
  'matrix',
])

/** What the terminal draws from what it reads. The rest comes with its figures. */
export const FROM_PRICES: ReadonlySet<BlockKind> = new Set([
  ...FROM_DAYS,
  ...NEEDS_OTHERS,
  'chart',
  'odds',
  // These colour whoever they name by its last month, or say where it trades.
  'flow',
  'tiles',
])

/** Whether a symbol that the writer names can be looked up next to it. */
function hasNeighbours({ about, question }: ResearchAsk): boolean {
  // Of a subject only the companies: a coin with those letters is anything.
  if (about.kind === 'topic') return question === 'companies'
  if (about.kind === 'group') return true
  return ['spot', 'perp', 'stocks'].includes(about.ref.cls)
}

/** The ones there is something to draw with. */
export function drawable(
  kinds: ReadonlyArray<BlockKind>,
  ask: ResearchAsk,
  { charts = [], outcomes, others }: Evidence,
): Array<BlockKind> {
  const days = charts.some(({ frame }) => frame === '1d')
  const neighbours = hasNeighbours(ask)
  // Only a company has sales to take costs away from.
  const sells =
    ask.about.kind !== 'one' ||
    ['company', 'project', 'network'].includes(kindOf(ask.about))
  return kinds.filter(
    (kind) =>
      (kind !== 'chart' || charts.length > 0) &&
      (!NEEDS_OTHERS.has(kind) || neighbours) &&
      (kind !== 'bridge' || sells) &&
      (!FROM_DAYS.has(kind) || days) &&
      (kind !== 'odds' || outcomes?.length) &&
      (kind !== 'rank' || others?.length),
  )
}
