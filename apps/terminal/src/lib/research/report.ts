// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A finished report: an answer, how long it holds, and the blocks it is made of.
 *
 * A block is one thing to look at, a chart with a box in it or a list of what
 * speaks for and against. Which ones a report has depends on what was asked.
 * The words in them are the model's. Prices, candles and moves are not: the
 * terminal works those out and the model only says what to show
 * (figures.ts). See draft.ts for what a model may send and what is dropped
 * from it.
 */
import type { AiEffort } from '@pairlens/shared/ai-models'
import type { AiProviderErrorKind } from '@/lib/analytics-events'
import type { Timeframe } from '@pairlens/shared/types'
import type { AskInstrument, ResearchAsk } from './ask'
import type { ResearchSource } from './web'

// ── The blocks ───────────────────────────────────────────────────────

/** Where a claim comes from: a page, or the terminal's own data. */
export type Cited = {
  /** An address among the report's sources, or `terminal`. */
  from: string
  /** A sentence of that page, word for word. The terminal checked it. */
  quote?: string
}

/** The small drawing next to a claim. */
export type SmallFigure =
  | { kind: 'bars'; values: Array<{ label: string; value: number }> }
  /** Prices in order, with the line they ran into. */
  | { kind: 'points'; values: Array<number>; line?: number }
  | { kind: 'step'; from: string; to: string }
  | { kind: 'number'; value: string; label: string }

export type Claim = {
  title: string
  text: string
  figure?: SmallFigure
  cited: Array<Cited>
}

/** Whose prices a drawing shows, and the name of the exchange they are from. */
export type Whose = AskInstrument & { on: string }

/** A question can be about anything, so an answer draws the prices of anyone. */
type OfAnybody = {
  /** Not there: it is of what the report is about. Only answers have it. */
  of?: Whose
}

/** One bar of a chart kept with the report: [opened at, o, h, l, c, volume]. */
export type Bar = [number, number, number, number, number, number]

/** The chart, with the box the answer holds in. */
export type ChartBlock = OfAnybody & {
  kind: 'chart'
  frame: Timeframe
  bars: Array<Bar>
  /** The box: places where the price turned, on both sides of the last one. */
  top: number
  bottom: number
  /** The three words in the box and above and under it. */
  labels: { above: string; inside: string; below: string }
  /** What it means when the price leaves on each side. */
  above: string
  below: string
  onDay: string
  /** Averages of the last closes, one value per bar. */
  averages: Array<{ days: number; values: Array<number | null> }>
  /** Turning points that say something together: rising lows, a flat top. */
  joined: Array<{ at: number; price: number }>
  volume: boolean
}

export type BarsBlock = {
  kind: 'bars'
  title: string
  unit: string
  values: Array<{ label: string; value: number; expected?: boolean }>
  cited: Array<Cited>
}

export type SplitBlock = {
  kind: 'split'
  title: string
  note: string
  unit: string
  parts: Array<{ name: string; note: string; value: number }>
  cited: Array<Cited>
}

/** A year of closes or several, with what happened written next to it. */
export type LineBlock = OfAnybody & {
  kind: 'line'
  title: string
  closes: Array<[number, number]>
  events: Array<{ at: number; price: number; title: string; text: string }>
}

export type ClaimsBlock = {
  kind: 'claims'
  sides: Array<{ title: string; claims: Array<Claim> }>
}

export type FlowSide = Array<{
  name: string
  symbol?: string
  note: string
  /** How much of it: 1 a little, 3 most of it. */
  weight: number
}>

/** Who pays it, and whom it pays. */
export type FlowBlock = {
  kind: 'flow'
  title: string
  note: string
  centre: { name: string; symbol?: string; note: string }
  payers: FlowSide
  suppliers: FlowSide
  cited: Array<Cited>
}

/** What each of them did since a day. Worked out here. */
export type MovesBlock = {
  kind: 'moves'
  title: string
  since: number
  rows: Array<{
    name: string
    symbol: string
    percent: number
    side?: 'own' | 'payer' | 'supplier'
  }>
  notes: Array<{ title: string; text: string }>
}

/** A whole group in one picture. Worked out here. */
export type RankBlock = {
  kind: 'rank'
  title: string
  by: 'recovered' | 'traded' | 'follows'
  rows: Array<{
    name: string
    symbol: string
    /** The bar, from 0 to 1. More than 1 when it came back past where it was. */
    share: number
    /** Percent, dollars or a correlation, by what the block is about. */
    value: number
    /** A second figure: how far it fell, what it traded before. */
    before?: number
  }>
}

/** What something cost over the years, from the prices that were found. */
export type StoryBlock = {
  kind: 'story'
  title: string
  unit: string
  points: Array<{ at: number; price: number; label: string; note: string }>
  cited: Array<Cited>
}

export type TimelineBlock = {
  kind: 'timeline'
  title: string
  rows: Array<{
    when: string
    title: string
    text: string
    value?: string
    note?: string
    cited: Array<Cited>
  }>
}

export type FoundToken = {
  chain: string
  address: string
  symbol: string
  name: string
  iconUrl?: string
  poolUsd: number
  worthUsd: number | null
  tradesDay: number
  since: number | null
}

/** Everything a search for coins found, and the few worth a card. */
export type FindsBlock = {
  kind: 'finds'
  title: string
  /** The words it was searched with. */
  words: Array<string>
  found: Array<FoundToken>
  picks: Array<{ chain: string; address: string; text: string }>
}

export type FactsBlock = {
  kind: 'facts'
  /** Without pages in the reports of 0.11.0. */
  facts: Array<{
    label: string
    value: string
    text: string
    cited?: Array<Cited>
  }>
}

export type TextBlock = {
  kind: 'text'
  title: string
  text: string
  cited: Array<Cited>
}

export type TableBlock = {
  kind: 'table'
  title: string
  columns: Array<string>
  rows: Array<{ name: string; cells: Array<string> }>
  cited: Array<Cited>
}

/** Every outcome with its price, and what the evidence says it is worth. */
export type OddsBlock = OfAnybody & {
  kind: 'odds'
  title: string
  rows: Array<{ name: string; price: number; worth?: number }>
}

// ── Drawn from the prices the terminal read ──────────────────────────

/** Several of them from the same day on, each in percent since then. */
export type VersusBlock = {
  kind: 'versus'
  title: string
  since: number
  rows: Array<{
    name: string
    symbol: string
    /** The one the report is about. */
    own?: boolean
    points: Array<[at: number, percent: number]>
  }>
  notes: Array<{ title: string; text: string }>
}

/** What each month did, year under year. */
export type MonthsBlock = OfAnybody & {
  kind: 'months'
  title: string
  years: Array<{
    year: number
    /** January to December, in percent. Null: no prices, or still to come. */
    months: Array<number | null>
    /** All of that year that there are prices for. */
    all: number
    /** Without its first or last months. */
    part?: boolean
  }>
}

/** How far it stood under its last high, and the times it fell the most. */
export type FallsBlock = OfAnybody & {
  kind: 'falls'
  title: string
  /** Percent under the highest close until then. 0 is a new high. */
  under: Array<[at: number, percent: number]>
  /** The deepest first. */
  falls: Array<{
    from: number
    low: number
    /** Below zero. */
    percent: number
    /** The day it stood as high again. Null: it has not yet. */
    back: number | null
  }>
}

/** How closely the days of each go together with the days of each other. */
export type MatrixBlock = {
  kind: 'matrix'
  title: string
  rows: Array<{ name: string; symbol: string }>
  /** Row by row, from -1 to 1. Null: too few days that both have. */
  values: Array<Array<number | null>>
  days: number
}

/** What the price did after each of a few days. */
export type AfterBlock = OfAnybody & {
  kind: 'after'
  title: string
  rows: Array<{
    at: number
    text: string
    /** Percent against the last close before that day, bar by bar. */
    path: Array<number>
  }>
  /** The place in a path of the last close before the day. */
  start: number
  /** Bars after it that are read out: two days, a week, a month. */
  steps: Array<{ bars: number; is: 'days' | 'week' | 'month' }>
}

/** How far it moves in a day, and how often. */
export type SwingsBlock = OfAnybody & {
  kind: 'swings'
  title: string
  /** How wide one bar is, in percent. */
  width: number
  bars: Array<{ from: number; days: number }>
  days: number
  /** Nine of ten days ended between these two. */
  usual: [low: number, high: number]
  last: number
}

/** At which prices it changed hands. */
export type ProfileBlock = OfAnybody & {
  kind: 'profile'
  title: string
  closes: Array<[at: number, close: number]>
  /** From the lowest price up. The shares add up to 1. */
  shelves: Array<{ low: number; high: number; share: number }>
  /** Seven tenths of it changed hands between these two. */
  most: [low: number, high: number]
}

// ── Drawn from figures of a page ─────────────────────────────────────

/** Several things over the same stretch of time, as lines or on top of each other. */
export type SeriesBlock = {
  kind: 'series'
  as: 'lines' | 'stack'
  title: string
  unit: string
  labels: Array<string>
  /** How many of the last ones are a forecast. */
  expected: number
  rows: Array<{ name: string; values: Array<number | null> }>
  cited: Array<Cited>
}

/** From one figure to the next: what is left of the sales, and why. */
export type BridgeBlock = {
  kind: 'bridge'
  title: string
  unit: string
  start: { label: string; value: number }
  steps: Array<{
    label: string
    value: number
    /** What the page does not account for. The terminal added it. */
    rest?: boolean
  }>
  end: { label: string; value: number }
  cited: Array<Cited>
}

/** Two figures of each, one across and one up. */
export type DotsBlock = {
  kind: 'dots'
  title: string
  across: string
  up: string
  points: Array<{
    name: string
    symbol?: string
    x: number
    y: number
    own?: boolean
  }>
  cited: Array<Cited>
}

/** What is expected: the lowest and highest forecast, and what they start from. */
export type RangesBlock = {
  kind: 'ranges'
  title: string
  rows: Array<{
    name: string
    unit: string
    low: number
    middle?: number
    high: number
    before?: number
    /** What the company itself said. */
    own?: number
  }>
  cited: Array<Cited>
}

/** A whole in tiles as large as their share, with what each did. */
export type TilesBlock = {
  kind: 'tiles'
  title: string
  unit: string
  parts: Array<{
    name: string
    symbol?: string
    value: number
    /** The last 30 days. Only of what trades here. */
    percent?: number
  }>
  cited: Array<Cited>
}

/** What people said, word for word. Every one was found on its page. */
export type QuotesBlock = {
  kind: 'quotes'
  title: string
  said: Array<{
    who: string
    role: string
    at?: number
    quote: string
    from: string
  }>
}

/** The ways it can go. No odds, and no price to aim at. */
export type CasesBlock = {
  kind: 'cases'
  title: string
  cases: Array<{
    title: string
    text: string
    needs: Array<string>
    /** What somebody would see first. */
    sign: string
  }>
}

export type ReportBlock =
  | ChartBlock
  | BarsBlock
  | SplitBlock
  | LineBlock
  | ClaimsBlock
  | FlowBlock
  | MovesBlock
  | RankBlock
  | StoryBlock
  | TimelineBlock
  | FindsBlock
  | FactsBlock
  | TextBlock
  | TableBlock
  | OddsBlock
  | VersusBlock
  | MonthsBlock
  | FallsBlock
  | MatrixBlock
  | AfterBlock
  | SwingsBlock
  | ProfileBlock
  | SeriesBlock
  | BridgeBlock
  | DotsBlock
  | RangesBlock
  | TilesBlock
  | QuotesBlock
  | CasesBlock

export type BlockKind = ReportBlock['kind']

// ── How long it holds ────────────────────────────────────────────────

export type GoodUntil = {
  /** The end of that day. There always is one: nothing holds for ever. */
  day: number
  /** What makes it that day, for whoever wonders. */
  because: 'age' | 'numbers' | 'event'
  /** The event in the model's words. Only with `because: 'event'`. */
  event?: string
  /** Prices that end it sooner, on closed candles of one venue. */
  price?: {
    ref: AskInstrument['ref']
    /** What to ask the venue for. An event's price is one of its outcomes. */
    pair: string
    frame: Timeframe
    above?: number
    below?: number
  }
}

export type OutOfDate = {
  /** When it stopped being true: the close, or the day. */
  at: number
  by: 'day' | 'above' | 'below'
  close?: number
}

// ── The report ───────────────────────────────────────────────────────

/** Who wrote it, by the names it had that day. */
export type ReportAi = {
  provider: string
  providerName: string
  model: string
  modelName: string
  effort: AiEffort | null
}

/** Something it names that people trade, as the writer called it. */
export type NamedThing = {
  /** The ticker it has in the US, or the letters of a coin. */
  symbol: string
  name: string
  is: 'stock' | 'coin'
}

export type ReportBody = {
  /** The answer, in a few words. */
  headline: string
  summary: string
  blocks: Array<ReportBlock>
  /** What to look at the next time. */
  checks: Array<string>
  dates: Array<{ at: number; text: string }>
  missing: Array<string>
  /** Something to be careful with, when there is. */
  careful?: string
  /** Where to go from here, as asks. */
  next: Array<ResearchAsk>
  /** The day it was written, what it cost. Null when it has no price. */
  price: { value: number; unit: string } | null
  /** How each point of the one before it fared. */
  compared?: Array<{
    state: 'still' | 'gone' | 'new'
    claim: string
    text: string
  }>
  /** What can be pressed in it. Not in the reports of 0.13.0 and before. */
  named?: Array<NamedThing>
  /** Only when the model did not manage the blocks: the report as text. */
  plain?: string
}

export type ResearchReport = ReportBody & {
  sources: Array<ResearchSource>
  /** The things around the subject that trade here. */
  members: Array<AskInstrument>
  /** What somebody asked about it afterwards, the oldest first. */
  asked?: Array<FollowUp>
}

export type ResearchFailure = {
  /** `nothing`: neither the terminal nor the web had a word about it. */
  kind: AiProviderErrorKind | 'nothing' | 'interrupted'
  /** What the provider said, in its words. */
  reason?: string
}

// ── What was asked about it ──────────────────────────────────────────

/** Words, or one more thing to look at, in the order they were written. */
export type AnswerPiece = { kind: 'words'; text: string } | ReportBlock

/** A question about a report. Its answer is a part of the report. */
export type FollowUp = {
  id: string
  question: string
  /** The block it is about, by its place. Left out: about all of it. */
  at?: number
  askedAt: number
  finishedAt?: number
  /** `waiting`: no AI is connected. */
  status: 'working' | 'done' | 'failed' | 'waiting'
  ai: ReportAi | null
  pieces: Array<AnswerPiece>
  /** Pages and instruments the report itself did not have. */
  sources: Array<ResearchSource>
  members: Array<AskInstrument>
  failure?: ResearchFailure
}
