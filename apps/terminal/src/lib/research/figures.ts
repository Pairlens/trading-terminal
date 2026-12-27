// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The figures of a report that the terminal works out itself.
 *
 * The writer says what to show: a box from about here to about there, these
 * companies since that day. Every price, candle and percentage in it comes
 * from the bars the terminal read. A level the writer named is moved to the
 * nearest place where the price really turned, so nobody waits for a number
 * that a model made up.
 */
import { turningPoints } from './chart-facts'
import { deepestFall, followsAs, movedSince, tradedADay } from './group-facts'
import { tokenId } from './gather'
import { partsOf } from './ask'
import type { Timeframe } from '@pairlens/shared/types'
import type { CopilotCandle } from '@/lib/copilot/tool-deps'
import type { AskInstrument, ResearchAsk } from './ask'
import type { DraftOf } from './draft'
import type { Chart, Evidence } from './evidence'
import type {
  Bar,
  ChartBlock,
  FindsBlock,
  LineBlock,
  MovesBlock,
  OddsBlock,
  RankBlock,
} from './report'
import { toOldestFirst } from '@/lib/copilot/tool-deps'

const DAY = 86_400_000

const barOf = ({ ts, open, high, low, close, volume }: CopilotCandle): Bar => [
  ts,
  open,
  high,
  low,
  close,
  volume,
]

// ── The chart with its box ───────────────────────────────────────────

/** What a report keeps of a chart: enough to see where it came from. */
const SHOWN_BARS = 90
/** A level this close to a real one was meant to be it. */
const SNAP = 0.03
const JOINED = 4

/** The last average of so many closes, for each bar. */
function averageOf(
  closes: ReadonlyArray<number>,
  days: number,
): Array<number | null> {
  let sum = 0
  return closes.map((close, index) => {
    sum += close
    if (index >= days) sum -= closes[index - days]
    return index >= days - 1 ? sum / days : null
  })
}

/** Every price where something happened, which is what a level can be. */
function levelsOf(candles: Array<CopilotCandle>): Array<number> {
  const { highs, lows } = turningPoints(candles)
  const closes = toOldestFirst(candles).map(({ close }) => close)
  return [
    ...highs.map(({ price }) => price),
    ...lows.map(({ price }) => price),
    ...[20, 50, 200].flatMap((days) => averageOf(closes, days).at(-1) ?? []),
    Math.max(...candles.map(({ high }) => high)),
    Math.min(...candles.map(({ low }) => low)),
  ]
}

const nearest = (levels: ReadonlyArray<number>, to: number) =>
  levels.reduce((best, level) =>
    Math.abs(level - to) < Math.abs(best - to) ? level : best,
  )

/** The level that was meant, or the first one on that side of the price. */
function edge(
  asked: number,
  last: number,
  levels: ReadonlyArray<number>,
  side: 'above' | 'below',
): number | null {
  const there = levels.filter((level) =>
    side === 'above' ? level > last * 1.002 : level < last * 0.998,
  )
  if (there.length === 0) return null
  const meant = nearest(there, asked)
  return Math.abs(meant / asked - 1) <= SNAP ? meant : nearest(there, last)
}

/** The chart that the question is about: four hours only when asked for. */
export function chartFor(
  charts: ReadonlyArray<Chart>,
  ask: ResearchAsk,
): Chart | null {
  const wanted: Timeframe | null = partsOf(ask).includes('fourHours')
    ? '4h'
    : null
  return (
    charts.find(({ frame }) => frame === wanted) ??
    // Less than two weeks of days is no chart: a new coin has its hours.
    charts.find(({ candles }) => candles.length >= 14) ??
    charts.at(0) ??
    null
  )
}

export function chartBlock(
  draft: DraftOf<'chart'>,
  chart: Chart | null,
  ask: ResearchAsk,
): ChartBlock | null {
  if (!chart || chart.candles.length < 14) return null
  const all = toOldestFirst(chart.candles)
  const last = all.at(-1)!.close
  const levels = levelsOf(chart.candles)
  const top = edge(draft.top, last, levels, 'above')
  const bottom = edge(draft.bottom, last, levels, 'below')
  if (top === null || bottom === null) return null

  const shown = all.slice(-SHOWN_BARS)
  const closes = all.map(({ close }) => close)
  const wants = partsOf(ask)
  const averages = [20, 50, 200]
    .filter((days) => days < 200 || wants.includes('averages'))
    .map((days) => ({
      days,
      values: averageOf(closes, days).slice(-SHOWN_BARS),
    }))
    .filter(({ values }) => values.some((value) => value !== null))
  const joined =
    draft.join &&
    turningPoints(chart.candles)
      [draft.join].map(({ price, at }) => ({
        at: Date.parse(at),
        price,
      }))
      .filter(({ at }) => at >= shown[0].ts)
      .slice(0, JOINED)
      .reverse()
  return {
    kind: 'chart',
    frame: chart.frame,
    bars: shown.map(barOf),
    top,
    bottom,
    labels: draft.labels,
    above: draft.above,
    below: draft.below,
    onDay: draft.onDay,
    averages,
    joined: joined && joined.length > 1 ? joined : [],
    volume: wants.includes('volume'),
  }
}

// ── A long time in one line ──────────────────────────────────────────

/** Fewer weeks than this say less than the days of a year. */
const YEARS = 80

export function lineBlock(
  { title, events }: DraftOf<'line'>,
  charts: ReadonlyArray<Chart>,
): LineBlock | null {
  // Weeks are only there when the question goes back further than a year.
  const weeks = charts.find(
    ({ frame, candles }) => frame === '1w' && candles.length >= YEARS,
  )
  const days = charts.find(({ frame }) => frame === '1d')
  const read = weeks ?? days
  if (!read || read.candles.length < 30) return null
  const bars = toOldestFirst(read.candles).slice(-366)
  const [first] = bars
  const last = bars.at(-1)!
  return {
    kind: 'line',
    title,
    closes: bars.map(({ ts, close }) => [ts, close]),
    events: events
      .filter(({ day }) => day >= first.ts - DAY && day <= last.ts + DAY)
      .sort((a, b) => a.day - b.day)
      .map(({ day, title: name, text }) => ({
        at: day,
        // The close of that day, or of the last one before a holiday.
        price: (bars.filter(({ ts }) => ts < day + DAY).at(-1) ?? first).close,
        title: name,
        text,
      })),
  }
}

// ── What each of them did ────────────────────────────────────────────

/** An instrument the report names, with a chart of its own here. */
export type Around = {
  instrument: AskInstrument
  symbol: string
  candles: Array<CopilotCandle>
  side?: 'own' | 'payer' | 'supplier'
  /** It is here because a block named it, not because it was asked about. */
  named?: boolean
}

export function movesBlock(
  { title, since, symbols, notes }: DraftOf<'moves'>,
  around: ReadonlyArray<Around>,
  now: number,
): MovesBlock | null {
  const from = Math.min(since ?? now - 30 * DAY, now - DAY)
  // What another block looked up has no business in this one.
  const meant = new Set(symbols.map((symbol) => symbol.trim().toUpperCase()))
  const shown = around.filter(
    ({ named, symbol }) => !named || meant.has(symbol.toUpperCase()),
  )
  const rows = shown.flatMap(({ instrument, symbol, candles, side }) => {
    const percent = movedSince(candles, from + DAY - 1)
    return percent === null
      ? []
      : [{ name: instrument.name, symbol, percent, side }]
  })
  return rows.length < 2
    ? null
    : { kind: 'moves', title, since: from, rows, notes }
}

// ── A group in one picture ───────────────────────────────────────────

const symbolOf = ({ ref, name }: AskInstrument) =>
  ref.cls === 'stocks'
    ? ref.id
    : ref.cls === 'spot' || ref.cls === 'perp'
      ? ref.id.split('-')[0]
      : name

export function rankBlock(
  { title }: DraftOf<'rank'>,
  { question }: ResearchAsk,
  { others = [], leader = [] }: Evidence,
): RankBlock | null {
  const by =
    question === 'traded'
      ? 'traded'
      : question === 'common'
        ? 'follows'
        : 'recovered'
  const rows = others.flatMap(({ instrument, candles }) => {
    const who = { name: instrument.name, symbol: symbolOf(instrument) }
    if (by === 'recovered') {
      const fall = deepestFall(candles)
      return fall
        ? [
            {
              ...who,
              share: Math.max(0, fall.wonBack),
              value: fall.wonBack * 100,
              before: fall.fell,
            },
          ]
        : []
    }
    if (by === 'traded') {
      const traded = tradedADay(candles)
      return traded
        ? [{ ...who, share: 0, value: traded.now, before: traded.before }]
        : []
    }
    const follows = followsAs(candles, leader)
    return follows === null
      ? []
      : [{ ...who, share: Math.max(0, follows), value: follows }]
  })
  if (rows.length < 2) return null
  // Dollars have no end to them, so the busiest one is the whole bar.
  const most = Math.max(...rows.map(({ value }) => value))
  return {
    kind: 'rank',
    title,
    by,
    rows: rows
      .map((row) =>
        by === 'traded' ? { ...row, share: row.value / most } : row,
      )
      .sort((a, b) => b.value - a.value),
  }
}

// ── What a search came back with ─────────────────────────────────────

export function findsBlock(
  { title, picks }: DraftOf<'finds'>,
  { tokens = [], searched = [] }: Evidence,
): FindsBlock | null {
  if (tokens.length === 0) return null
  const byId = new Map(
    tokens.map((token) => [tokenId(token).toLowerCase(), token]),
  )
  return {
    kind: 'finds',
    title,
    words: searched,
    found: [...tokens],
    picks: picks.flatMap(({ id, text }) => {
      const token = byId.get(id.trim().toLowerCase())
      return token ? [{ chain: token.chain, address: token.address, text }] : []
    }),
  }
}

// ── The odds ─────────────────────────────────────────────────────────

const sameName = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase()

export function oddsBlock(
  { title, worth }: DraftOf<'odds'>,
  { outcomes = [] }: Evidence,
): OddsBlock | null {
  if (outcomes.length === 0) return null
  return {
    kind: 'odds',
    title,
    rows: outcomes.slice(0, 12).map(({ name, price }) => {
      const said = worth.find((entry) => sameName(entry.name, name))
      return {
        name,
        price,
        // Cents were asked for. A share of one is what some send.
        worth:
          said && said.cents >= 0 && said.cents <= 100
            ? said.cents / 100
            : undefined,
      }
    }),
  }
}
