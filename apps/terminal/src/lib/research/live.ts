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
import { priceNow } from './build-report'
import type { ResearchAsk } from './ask'
import type { Evidence } from './evidence'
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
  state: 'found' | 'reading' | 'read'
}

export type ResearchLive = {
  /** Null while it stands in line behind another one. */
  startedAt: number | null
  minutes: number
  step: ResearchStep
  figures: Array<LiveFigure>
  pages: Array<LivePage>
  /** What it is looking for on the web right now. */
  searching: string | null
}

const DAY = 86_400_000
const MOST_FIGURES = 3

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
  /** What it is looking for, or the page it has open. */
  searching: string | null
  reading: string | null
}

type AnswersLive = {
  live: Record<string, AnswerLive>
  /** Null ends it. */
  tell: (id: string, step: Partial<AnswerLive> | null) => void
}

const SILENT: AnswerLive = { text: '', searching: null, reading: null }

export const useAnswersLive = create<AnswersLive>((set) => ({
  live: {},
  tell: (id, step) =>
    set(({ live: { [id]: before, ...live } }) => ({
      live: step
        ? {
            ...live,
            [id]: {
              ...((before) ?? SILENT),
              ...step,
            },
          }
        : live,
    })),
}))

/** The state after an event. */
function after(
  live: ResearchLive,
  event: ResearchEvent,
  ask: ResearchAsk,
): ResearchLive {
  const page = (url: string, state: LivePage['state']) =>
    live.pages.map((one) => (one.url === url ? { ...one, state } : one))
  switch (event.kind) {
    case 'step':
      return { ...live, step: event.step, searching: null }
    case 'evidence':
      return { ...live, figures: figuresOf(event.evidence, ask) }
    case 'search':
      return { ...live, searching: event.words }
    case 'found':
      return {
        ...live,
        searching: null,
        pages: [
          ...live.pages,
          ...event.pages
            .filter(({ url }) => !live.pages.some((one) => one.url === url))
            .map(({ url, title, publishDate }) => ({
              url,
              title,
              publishDate,
              state: 'found' as const,
            })),
        ],
      }
    case 'open':
      return { ...live, pages: page(event.url, 'reading') }
    case 'opened':
      return { ...live, pages: page(event.url, 'read') }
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
          [id]: {
            startedAt: null,
            minutes,
            step: 'reading',
            figures: [],
            pages: [],
            searching: null,
          },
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

/** How far it is, from 0 to 1. It never says it is done before it is. */
export function progressOf(live: ResearchLive, now: number): number {
  if (live.startedAt === null) return 0
  const spent = (now - live.startedAt) / (live.minutes * 60_000)
  const [least, most] = {
    reading: [0.02, 0.25],
    following: [0.12, 0.75],
    writing: [0.6, 0.97],
  }[live.step]
  return Math.max(least, Math.min(most, spent))
}
