// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** One block of every kind, made the way the terminal makes them. */
import { buildBlock } from '../build-report'
import { readDraft } from '../draft'
import { Library } from '../web'
import { HOW } from '../write-prompt'
import { DAY, TODAY, askOf, company, daily, wave } from './fixtures'
import type { Around } from '../figures'
import type { BlockKind, ReportBlock } from '../report'

export const PAGE = 'https://sec.example/filing'
export const QUOTE = 'A sentence of that page, word for word'
export const kinds = Object.keys(HOW) as Array<BlockKind>

/** The example the writer is shown, with an address of a page that was read. */
export const shownFor = (kind: BlockKind): string =>
  HOW[kind][0].replaceAll('https://…', PAGE)

export const draftedOf = async (kind: BlockKind) => {
  const draft = await readDraft(
    JSON.stringify({
      headline: 'x',
      summary: 'x',
      blocks: [JSON.parse(shownFor(kind))],
    }),
  )
  return draft!.blocks.at(0)
}

const library = new Library()
library.add([{ url: PAGE, title: 'It', excerpt: `It says: ${QUOTE}.` }])
const steps = (times: number, days = 400) =>
  daily(
    Array.from(
      { length: days },
      (_, i) => 100 + times * 10 * Math.sin(i / 9) + i / 20,
    ),
  )
const around: Array<Around> = ['NVDA', 'AMD', 'AVGO', 'TSM', 'MSFT'].map(
  (symbol, i) => ({
    instrument: company(symbol),
    symbol,
    candles: steps(i + 1),
    side: i === 0 ? ('own' as const) : undefined,
  }),
)
export const context = {
  ask: askOf({ about: { kind: 'one', ...company('NVDA') } }),
  evidence: {
    name: 'NVDA',
    facts: [],
    news: [],
    charts: [
      { pair: 'NVDA', frame: '1d' as const, candles: wave(365, 60, 80) },
    ],
    years: steps(3, 1_200),
  },
  library,
  around,
  now: TODAY + DAY / 2,
}

/** Drawn from a group, a market or a list of coins, and not from prices. */
const fromElsewhere: Partial<Record<BlockKind, ReportBlock>> = {
  rank: {
    kind: 'rank',
    title: 'Who came back',
    by: 'recovered',
    rows: [
      {
        name: 'Hyperliquid',
        symbol: 'HYPE',
        share: 1.44,
        value: 144,
        before: -16,
      },
      { name: 'Solana', symbol: 'SOL', share: 0.56, value: 56, before: -25 },
    ],
  },
  finds: {
    kind: 'finds',
    title: 'Every penguin',
    words: ['penguin'],
    found: [
      {
        chain: 'solana',
        address: 'pengu1',
        symbol: 'PENGU',
        name: 'Pudgy Penguins',
        poolUsd: 218_000_000,
        worthUsd: 1_900_000_000,
        tradesDay: 6_400,
        since: TODAY - 300 * DAY,
      },
      {
        chain: 'base',
        address: 'pengu2',
        symbol: 'PEN',
        name: '=HYPERLINK("https://bad.example")',
        poolUsd: 1_200,
        worthUsd: null,
        tradesDay: 3,
        since: null,
      },
    ],
    picks: [
      { chain: 'solana', address: 'pengu1', text: 'The one with a pool.' },
    ],
  },
  odds: {
    kind: 'odds',
    title: 'What it costs',
    rows: [
      { name: 'No cut', price: 0.62, worth: 0.7 },
      { name: 'A cut', price: 0.38 },
    ],
  },
}
export const alone = kinds.filter((kind) => !(kind in fromElsewhere))

export const builtOf = async (kind: BlockKind): Promise<ReportBlock> =>
  fromElsewhere[kind] ?? buildBlock((await draftedOf(kind))!, context)!
