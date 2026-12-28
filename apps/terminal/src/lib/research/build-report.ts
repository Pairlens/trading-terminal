// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * From what the writer sent to a report somebody can rely on.
 *
 * Everything that can be checked is checked here: an address has to be one of
 * the pages that were read, a quote has to be in that page word for word, a
 * figure needs somebody who says so, and a next step has to be one the
 * terminal can take. What does not hold is left out, and the rest stays.
 */
import { DAY_MS, settleGoodUntil } from './good-until'
import { askKey, isAskQuestion, isWholeQuestion, questionsFor } from './ask'
import {
  chartBlock,
  chartFor,
  findsBlock,
  lineBlock,
  movesBlock,
  oddsBlock,
  rankBlock,
} from './figures'
import { knownAddress } from './known-links'
import { namedThings } from './names'
import {
  bridgeBlock,
  dotsBlock,
  rangesBlock,
  seriesBlock,
  tilesBlock,
} from './page-figures'
import {
  afterBlock,
  fallsBlock,
  matrixBlock,
  monthsBlock,
  profileBlock,
  swingsBlock,
  versusBlock,
} from './price-figures'
import { baseOf, priceUnit } from './subject'
import type { AskInstrument, ResearchAsk } from './ask'
import type { DraftBlock, DraftOf, ReportDraft } from './draft'
import type { Chart, Evidence } from './evidence'
import type { Around } from './figures'
import type {
  ChartBlock,
  Cited,
  Claim,
  FlowBlock,
  GoodUntil,
  ReportBlock,
  ResearchReport,
} from './report'
import type { Library } from './web'

/** What the terminal itself measured, as the source of a claim. */
export const TERMINAL = 'terminal'

export type BuildContext = {
  ask: ResearchAsk
  evidence: Evidence
  library: Library
  /** The instruments around the subject that have a chart here. */
  around: ReadonlyArray<Around>
  now: number
}

// ── Who says so ──────────────────────────────────────────────────────

/** The way two copies of a sentence can differ and still be the same. */
const flat = (words: string) =>
  words
    .normalize('NFKC')
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/[\u201c\u201d\u00ab\u00bb]/g, '"')
    .replace(/[\u2010-\u2015]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()

/** Shorter than this it is a phrase, and any page has it. */
const SHORTEST_QUOTE = 24

function citer(library: Library) {
  const sources = library.sources()
  return (cited: ReadonlyArray<{ from: string; quote?: string }>) => {
    const kept = new Map<string, Cited>()
    for (const { from, quote } of cited) {
      if (from.trim().toLowerCase() === TERMINAL) {
        kept.set(TERMINAL, { from: TERMINAL })
        continue
      }
      const url = knownAddress(from, sources)
      if (!url) continue
      const words = quote?.replace(/^["'\s]+|["'\s]+$/g, '') ?? ''
      const said =
        words.length >= SHORTEST_QUOTE &&
        flat(library.textOf(url)).includes(flat(words))
      kept.set(url, said ? { from: url, quote: words } : { from: url })
    }
    return [...kept.values()]
  }
}

// ── The blocks ───────────────────────────────────────────────────────

function flowBlock(
  { title, note, centre, payers, suppliers }: DraftOf<'flow'>,
  cited: Array<Cited>,
  ask: ResearchAsk,
): FlowBlock | null {
  if (payers.length + suppliers.length < 2) return null
  const name = ask.about.kind === 'topic' ? ask.about.words : ask.about.name
  return {
    kind: 'flow',
    title,
    note,
    centre: {
      name,
      symbol: ask.about.kind === 'one' ? baseOf(ask.about.ref) : undefined,
      note: centre,
    },
    payers: payers.map(withoutEmpty),
    suppliers: suppliers.map(withoutEmpty),
    cited,
  }
}

const withoutEmpty = <T extends { symbol?: string }>(side: T): T => ({
  ...side,
  symbol: side.symbol || undefined,
})

export function buildBlock(
  block: DraftBlock,
  { ask, evidence, library, around, now }: BuildContext,
): ReportBlock | null {
  const cite = citer(library)
  const charts = evidence.charts ?? []
  const year = charts.find(({ frame }) => frame === '1d')?.candles ?? []
  const years = evidence.years?.length ? evidence.years : year
  switch (block.kind) {
    case 'chart':
      return chartBlock(block, chartFor(charts, ask), ask)
    case 'line':
      return lineBlock(block, charts)
    case 'moves':
      return movesBlock(block, around, now)
    case 'rank':
      return rankBlock(block, ask, evidence)
    case 'finds':
      return findsBlock(block, evidence)
    case 'odds':
      return oddsBlock(block, evidence)
    case 'versus':
      return versusBlock(block, around, now)
    case 'matrix':
      return matrixBlock(block, around)
    case 'months':
      return monthsBlock(block, years)
    case 'falls':
      return fallsBlock(block, years)
    case 'after':
      return afterBlock(block, years)
    case 'swings':
      return swingsBlock(block, year)
    case 'profile':
      return profileBlock(block, year)
    case 'cases':
      return block
    case 'quotes': {
      // Only what the page really says. A made-up quote is worse than a wrong
      // figure: it puts words into the mouth of somebody.
      const said = block.said.flatMap(({ from, day, quote, ...who }) => {
        const [kept] = cite([{ from, quote }])
        return kept?.quote
          ? [{ ...who, at: day, quote: kept.quote, from: kept.from }]
          : []
      })
      return said.length > 0
        ? { kind: 'quotes', title: block.title, said }
        : null
    }
    case 'claims': {
      const sides = block.sides.map(({ title, claims }) => ({
        title,
        claims: claims.map(({ sources, figure, ...claim }): Claim => {
          const cited = cite(sources)
          // A drawing is believed more than a sentence is.
          return { ...claim, cited, figure: cited.length ? figure : undefined }
        }),
      }))
      return { kind: 'claims', sides }
    }
    case 'timeline':
      return {
        ...block,
        rows: block.rows.map(({ sources, value, note, ...row }) => ({
          ...row,
          value: value || undefined,
          note: note || undefined,
          cited: cite(sources),
        })),
      }
    case 'facts': {
      const facts = block.facts
        .map(({ sources, ...fact }) => ({ ...fact, cited: cite(sources) }))
        .filter(({ cited }) => cited.length > 0)
      return facts.length > 0 ? { kind: 'facts', facts } : null
    }
    case 'text': {
      const { sources, ...text } = block
      return { ...text, cited: cite(sources) }
    }
  }
  // The rest are figures out of a page, and a figure needs its page.
  const { sources, ...figure } = block
  const cited = cite(sources)
  if (cited.length === 0) return null
  switch (figure.kind) {
    case 'flow':
      return flowBlock(figure as DraftOf<'flow'>, cited, ask)
    case 'series':
      return seriesBlock(figure, cited)
    case 'bridge':
      return bridgeBlock(figure, cited)
    case 'dots':
      return dotsBlock(figure, cited, ask)
    case 'ranges':
      return rangesBlock(figure, cited)
    case 'tiles':
      return tilesBlock(figure, cited, around, now)
    case 'story':
      return {
        kind: 'story',
        title: figure.title,
        unit: figure.unit,
        points: figure.points
          .map(({ day, ...point }) => ({ at: day, ...point }))
          .sort((a, b) => a.at - b.at),
        cited,
      }
    default:
      return { ...figure, cited }
  }
}

// ── Where to go from here ────────────────────────────────────────────

/** Everything the report names that has a chart here, the subject first. */
export function membersOf({ ask, evidence, around }: BuildContext) {
  const { about } = ask
  const named = new Map<string, AskInstrument>()
  const add = (instrument: AskInstrument) =>
    named.set(
      `${instrument.ref.cls}:${instrument.ref.market}:${instrument.ref.id}`,
      instrument,
    )
  if (about.kind === 'one')
    add({ ref: about.ref, name: about.name, iconUrl: about.iconUrl })
  if (about.kind === 'group') about.members.forEach(add)
  for (const { instrument } of evidence.others ?? []) add(instrument)
  for (const { instrument } of around) add(instrument)
  return [...named.values()]
}

function nextAsks(
  draft: ReportDraft['next'],
  members: ReadonlyArray<AskInstrument>,
  { ask }: BuildContext,
): Array<ResearchAsk> {
  const asked = new Set([askKey(ask)])
  const next: Array<ResearchAsk> = []
  for (const { about: named, question, words } of draft) {
    const wanted = named.trim().toLowerCase()
    const member = members.find(
      ({ ref, name }) =>
        name.toLowerCase() === wanted || baseOf(ref).toLowerCase() === wanted,
    )
    const about: ResearchAsk['about'] =
      !wanted || wanted === 'same'
        ? ask.about
        : member
          ? { kind: 'one', ...member }
          : { kind: 'topic', words: named }
    const listed =
      isAskQuestion(question) && questionsFor(about).includes(question)
    // What nobody drew a button for is asked in words, when there are any.
    if (!listed && !isWholeQuestion(words)) continue
    const step: ResearchAsk = {
      about:
        listed || about.kind !== 'topic' ? about : { kind: 'topic', words },
      question: listed ? question : 'own',
      ...(listed || about.kind === 'topic' ? {} : { words }),
      where: ask.where,
      ...(ask.sites ? { sites: ask.sites } : {}),
    }
    const key = askKey(step)
    if (asked.has(key)) continue
    asked.add(key)
    next.push(step)
  }
  return next.slice(0, 4)
}

// ── The whole of it ──────────────────────────────────────────────────

/** What the price was. A report about a group has none of its own. */
export function priceNow(
  { about }: ResearchAsk,
  charts: ReadonlyArray<Chart> = [],
): { value: number; unit: string } | null {
  if (about.kind !== 'one') return null
  const bars = charts.at(-1)?.candles ?? []
  if (bars.length === 0) return null
  const last = bars.reduce((best, bar) => (bar.ts > best.ts ? bar : best))
  return { value: last.close, unit: priceUnit(about.ref) }
}

function goodUntil(
  { good }: ReportDraft,
  drawn: ChartBlock | undefined,
  { ask, evidence, now }: BuildContext,
): GoodUntil {
  const { about } = ask
  const chart = chartFor(evidence.charts ?? [], ask)
  const last = priceNow(ask, evidence.charts)?.value
  return settleGoodUntil(
    ask,
    // What is drawn is what ends it. Two different boxes would be a riddle.
    drawn ? { ...good, above: drawn.top, below: drawn.bottom } : good,
    {
      now,
      numbersAt: evidence.numbersAt,
      price:
        about.kind === 'one' && chart && last
          ? { ref: about.ref, pair: chart.pair, frame: chart.frame, last }
          : null,
    },
  )
}

export function buildReport(
  draft: ReportDraft,
  context: BuildContext,
): { report: ResearchReport; good: GoodUntil } {
  const { ask, evidence, library, now } = context
  const blocks = draft.blocks.flatMap(
    (block) => buildBlock(block, context) ?? [],
  )
  const drawn = blocks.find((block) => block.kind === 'chart')
  const members = membersOf(context)
  return {
    good: goodUntil(draft, drawn, context),
    report: {
      headline: draft.headline,
      summary: draft.summary,
      named: namedThings(draft.named),
      blocks,
      checks: draft.checks,
      dates: draft.dates
        .map(({ day, text }) => ({ at: day, text }))
        .filter(({ at }) => at > now - DAY_MS)
        .sort((a, b) => a.at - b.at),
      missing: draft.missing,
      careful: draft.careful || undefined,
      next: nextAsks(draft.next, members, context),
      price: priceNow(ask, evidence.charts),
      compared: draft.compared.length > 0 ? draft.compared : undefined,
      sources: library.sources(),
      members,
    },
  }
}
