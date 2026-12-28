// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a report at work is doing this second, for the page, the rail and the
 * card in the chat. Only in this window and only while it works: what is worth
 * keeping is in the research store.
 */
import { create } from 'zustand'
import { chartFacts } from './chart-facts'
import { deepestFall, movedSince } from './group-facts'
import { lineOf } from './live-line'
import { priceNow } from './build-report'
import type { ResearchAsk } from './ask'
import type { Evidence } from './evidence'
import type { LiveDraft } from './follow-draft'
import type { LiveLine } from './live-line'
import type { ResearchNote } from './look-further'
import type { ResearchEvent, ResearchStep } from './run-research'

/** A figure the terminal had at once. The page has the words for each. */
export type LiveFigure =
  | { kind: 'price'; value: number; unit: string; month: number | null }
  | { kind: 'range'; percent: number }
  | { kind: 'high'; percent: number; at: number }
  | { kind: 'numbers'; at: number }
  | { kind: 'favourite'; name: string; price: number }
  | { kind: 'coins'; count: number; traded: number }
  | { kind: 'best' | 'worst'; name: string; month: number }
  | { kind: 'fell'; name: string; percent: number }

export type LivePage = {
  url: string
  title: string
  publishDate?: string | null
  /** How it begins, or the part that was found. Often there is none. */
  excerpt: string
  state: 'found' | 'reading' | 'read'
}

/** Something it went to look for: words on the web, or a read in here. */
export type LiveErrand =
  | { kind: 'search'; words: string; done: boolean }
  | { kind: 'read'; tool: string; of: string; done: boolean }

export type ResearchLive = {
  /** Null while it stands in line behind another one. */
  startedAt: number | null
  minutes: number
  step: ResearchStep
  figures: Array<LiveFigure>
  /** The charts it has read, its own first. */
  lines: Array<LiveLine>
  pages: Array<LivePage>
  /** In the order they were begun. */
  errands: Array<LiveErrand>
  notes: Array<ResearchNote>
  /** What it is thinking about, in its own words. Not every model says. */
  thought: string | null
  /** The report as far as it is written. */
  draft: LiveDraft | null
}

const DAY = 86_400_000
const MOST_FIGURES = 3
/** More lines than this are wallpaper. */
const MOST_LINES = 24
/** What fits on a sheet. */
const EXCERPT = 420

const STARTING: Omit<ResearchLive, 'minutes'> = {
  startedAt: null,
  step: 'reading',
  figures: [],
  lines: [],
  pages: [],
  errands: [],
  notes: [],
  thought: null,
  draft: null,
}

/** What it went to look for and has not come back with. */
export const errandOf = (live: ResearchLive): LiveErrand | undefined =>
  live.errands.filter(({ done }) => !done).at(-1)

/** A page's own words, without the marks it was written with. */
export const sheetText = (excerpt: string): string => {
  const words = excerpt
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[#*_`>|~]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (words.length <= EXCERPT) return words
  const cut = words.slice(0, EXCERPT)
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), EXCERPT / 2))}…`
}

/** The first three things worth a look while the rest is on its way. */
export function figuresOf(
  evidence: Evidence,
  ask: ResearchAsk,
): Array<LiveFigure> {
  const {
    charts = [],
    numbersAt,
    outcomes = [],
    others = [],
    tokens,
  } = evidence
  const figures: Array<LiveFigure> = []
  const [favourite] = outcomes
  if (favourite) figures.push({ kind: 'favourite', ...favourite })
  if (tokens)
    figures.push({
      kind: 'coins',
      count: tokens.length,
      traded: tokens.filter(({ tradesDay }) => tradesDay >= 50).length,
    })

  const days = charts.find(({ frame }) => frame === '1d') ?? charts.at(0)
  const price = priceNow(ask, charts)
  if (days && price && !favourite) {
    const facts = chartFacts(days.candles, days.frame)
    const last = Math.max(...days.candles.map(({ ts }) => ts))
    figures.push({
      kind: 'price',
      ...price,
      month: movedSince(days.candles, last - 30 * DAY),
    })
    if (facts?.typicalBarPercent && days.frame === '1d')
      figures.push({ kind: 'range', percent: facts.typicalBarPercent })
    if (facts)
      figures.push({
        kind: 'high',
        percent: facts.belowHighPercent,
        at: Date.parse(facts.high.at),
      })
  }
  if (numbersAt) figures.splice(1, 0, { kind: 'numbers', at: numbersAt })

  if (ask.about.kind === 'group') {
    const moved = others
      .flatMap(({ instrument, candles }) => {
        const last = Math.max(...candles.map(({ ts }) => ts))
        const month = movedSince(candles, last - 30 * DAY)
        return month === null ? [] : [{ name: instrument.name, month }]
      })
      .sort((a, b) => b.month - a.month)
    const best = moved.at(0)
    const worst = moved.at(-1)
    if (best) figures.push({ kind: 'best', ...best })
    if (worst && moved.length > 1) figures.push({ kind: 'worst', ...worst })
    const [deepest] = others
      .flatMap(({ instrument, candles }) => {
        const fall = deepestFall(candles)
        return fall ? [{ name: instrument.name, percent: fall.fell }] : []
      })
      .sort((a, b) => a.percent - b.percent)
    if (deepest) figures.push({ kind: 'fell', ...deepest })
  }
  return figures.slice(0, MOST_FIGURES)
}

type LiveStore = {
  live: Record<string, ResearchLive>
  start: (id: string, minutes: number) => void
  begin: (id: string) => void
  see: (id: string, event: ResearchEvent, ask: ResearchAsk) => void
  end: (id: string) => void
}

/** An answer to a question about a report, as far as it got. */
export type AnswerLive = {
  text: string
  /** False while it looks something up. What it said before is still there. */
  writing: boolean
  /** What it is looking for, or the page it has open. */
  searching: string | null
  reading: string | null
  /** What it reads in the terminal. */
  looking: { tool: string; of: string } | null
}

type AnswersLive = {
  live: Record<string, AnswerLive>
  /** Null ends it. */
  tell: (id: string, step: Partial<AnswerLive> | null) => void
}

const SILENT: AnswerLive = {
  text: '',
  writing: false,
  searching: null,
  reading: null,
  looking: null,
}

export const useAnswersLive = create<AnswersLive>((set) => ({
  live: {},
  tell: (id, step) =>
    set(({ live: { [id]: before, ...live } }) => ({
      live: step
        ? {
            ...live,
            [id]: {
              ...(before ?? SILENT),
              ...step,
            },
          }
        : live,
    })),
}))

const settled = (
  errands: Array<LiveErrand>,
  same: (errand: LiveErrand) => boolean,
): Array<LiveErrand> => {
  const at = errands.findIndex((one) => !one.done && same(one))
  return errands.map((one, i) => (i === at ? { ...one, done: true } : one))
}

/** The line of an instrument, in the place of the one it had. */
function withLine(lines: Array<LiveLine>, line: LiveLine): Array<LiveLine> {
  const at = lines.findIndex(({ name }) => name === line.name)
  // The first look is the year. A later one is a detail of it.
  if (at !== -1) return lines
  return line.own ? [line, ...lines] : [...lines, line].slice(0, MOST_LINES)
}

/** The state after an event. */
export function after(
  live: ResearchLive,
  event: ResearchEvent,
  ask: ResearchAsk,
): ResearchLive {
  const page = (url: string, state: LivePage['state']) =>
    live.pages.map((one) => (one.url === url ? { ...one, state } : one))
  switch (event.kind) {
    case 'step':
      return {
        ...live,
        step: event.step,
        errands: live.errands.map((one) => ({ ...one, done: true })),
        thought: null,
      }
    case 'evidence':
      return { ...live, figures: figuresOf(event.evidence, ask) }
    case 'bars':
      return { ...live, lines: withLine(live.lines, lineOf(event.bars)) }
    case 'search':
      return {
        ...live,
        errands: [
          ...live.errands,
          { kind: 'search', words: event.words, done: false },
        ],
      }
    case 'searched':
      return {
        ...live,
        errands: settled(
          live.errands,
          (one) => one.kind === 'search' && one.words === event.words,
        ),
      }
    case 'read': {
      const { tool, of } = event
      return {
        ...live,
        errands: [...live.errands, { kind: 'read', tool, of, done: false }],
      }
    }
    case 'had':
      return {
        ...live,
        errands: settled(
          live.errands,
          (one) =>
            one.kind === 'read' &&
            one.tool === event.tool &&
            one.of === event.of,
        ),
      }
    case 'found':
      return {
        ...live,
        pages: [
          ...live.pages,
          ...event.pages
            .filter(({ url }) => !live.pages.some((one) => one.url === url))
            .map(({ url, title, publishDate, excerpt }) => ({
              url,
              title,
              publishDate,
              excerpt: sheetText(excerpt),
              state: 'found' as const,
            })),
        ],
      }
    case 'open':
      return { ...live, pages: page(event.url, 'reading') }
    case 'opened':
      return { ...live, pages: page(event.url, 'read') }
    case 'note':
      return { ...live, notes: [...live.notes, event.note] }
    case 'thought':
      return { ...live, thought: event.text }
    case 'draft':
      return { ...live, draft: event.draft }
  }
}

export const useResearchLive = create<LiveStore>((set) => {
  const change = (id: string, step: (live: ResearchLive) => ResearchLive) =>
    set(({ live }) => {
      const one = live[id] as ResearchLive | undefined
      return one ? { live: { ...live, [id]: step(one) } } : {}
    })
  return {
    live: {},
    start: (id, minutes) =>
      set(({ live }) => ({
        live: {
          ...live,
          [id]: { ...STARTING, minutes },
        },
      })),
    begin: (id) => change(id, (live) => ({ ...live, startedAt: Date.now() })),
    see: (id, event, ask) => change(id, (live) => after(live, event, ask)),
    end: (id) =>
      set(({ live: { [id]: _done, ...live } }) => ({
        live,
      })),
  }
})

/** A report has about this many blocks. */
const USUAL_BLOCKS = 6

/** Goes with the time, and slower and slower before it gets to the end. */
function easing(spent: number, most: number): number {
  const straight = most * 0.7
  if (spent <= straight) return spent
  const rest = most - straight
  return straight + rest * (1 - Math.exp((straight - spent) / rest))
}

/** The first block is there, or it is on it. Before that there is a headline. */
export const hasBlocks = (draft: LiveDraft | null | undefined): boolean =>
  Boolean(draft && (draft.writing || draft.report.blocks.length > 0))

/**
 * How far it is, from 0 to 1. It never says it is done before it is, and it
 * never stands still: a bar that does looks like something that broke.
 */
export function progressOf(live: ResearchLive, now: number): number {
  if (live.startedAt === null) return 0
  const spent = (now - live.startedAt) / (live.minutes * 60_000)
  const [least, most] = {
    reading: [0.02, 0.25],
    following: [0.12, 0.75],
    writing: [0.6, 0.97],
  }[live.step]
  const written = live.draft
    ? 0.7 + 0.25 * Math.min(1, live.draft.report.blocks.length / USUAL_BLOCKS)
    : 0
  return Math.max(least, written, easing(spent, most))
}
