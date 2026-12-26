// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { askKey } from '../ask'
import type { CopilotCandle } from '@/lib/copilot/tool-deps'
import type { ResearchEntry } from '@/stores/research-store'
import type { AskInstrument, ResearchAsk } from '../ask'
import type { ResearchReport } from '../report'

export const DAY = 86_400_000
/** A day like any other, at midnight UTC. */
export const TODAY = Date.UTC(2026, 11, 26)

export const coin = (symbol: string, market = 'okx'): AskInstrument => ({
  ref: { cls: 'spot', market, id: `${symbol}-USDT` },
  name: symbol,
})
export const company = (symbol: string): AskInstrument => ({
  ref: { cls: 'stocks', market: 'alpaca', id: symbol },
  name: symbol,
})

export const askOf = (over: Partial<ResearchAsk> = {}): ResearchAsk => ({
  about: { kind: 'one', ...coin('SOL') },
  question: 'chart',
  where: 'everywhere',
  ...over,
})

/** One bar a day, the last one today. */
export const daily = (
  closes: ReadonlyArray<number>,
  volume: (index: number) => number = () => 10,
  last = TODAY,
): Array<CopilotCandle> =>
  closes.map((close, index) => ({
    ts: last - (closes.length - 1 - index) * DAY,
    open: close,
    high: close,
    low: close,
    close,
    volume: volume(index),
  }))

/** Up and down between two prices, in twenty days. */
export const wave = (days: number, low: number, high: number) =>
  daily(
    Array.from(
      { length: days },
      (_, i) =>
        (low + high) / 2 +
        ((high - low) / 2) * Math.sin(((i - days + 1) * Math.PI) / 10),
    ),
  )

export const entryOf = (over: Partial<ResearchEntry> = {}): ResearchEntry => {
  const ask = over.ask ?? askOf()
  return {
    id: 'r-1',
    ask,
    key: askKey(ask),
    status: 'done',
    origin: 'page',
    language: 'en',
    askedAt: TODAY,
    finishedAt: TODAY,
    tries: 1,
    ai: null,
    headline: 'Almost',
    summary: '',
    good: { day: TODAY + 14 * DAY, because: 'age' },
    again: false,
    ...over,
  }
}

export const reportOf = (
  over: Partial<ResearchReport> = {},
): ResearchReport => ({
  headline: 'Almost',
  summary: 'It needs a close above 63.',
  blocks: [],
  checks: [],
  dates: [],
  missing: [],
  next: [],
  price: null,
  sources: [],
  members: [],
  ...over,
})

/** The list as another run of the terminal left it. */
export const savedList = (items: ReadonlyArray<ResearchEntry>) =>
  ['pairlens:research.reports', JSON.stringify({ version: 1, items })] as const
