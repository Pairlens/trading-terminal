// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The programs of "Paste one of these". Each is a file that is type checked and
// runs as it stands, and the page shows that file. What they print was printed
// on 30 December 2026.
import chart from './examples/chart.ts?raw'
import order from './examples/order.ts?raw'
import prices from './examples/prices.ts?raw'
import question from './examples/question.ts?raw'

export type Runs = 'prices' | 'chart' | 'order' | 'question'

export interface Program {
  runs: Runs
  /** What its chip says. */
  label: string
  code: string
  /** What a terminal shows under the command. Nothing for the chart, which is
   * drawn instead. */
  prints?: string
  note: string
}

/** The file without its license and with nothing before the first line. */
const shown = (file: string) => file.replace(/^(\/\/.*\n)*\s*/, '').trimEnd()

export const PROGRAMS: ReadonlyArray<Program> = [
  {
    runs: 'prices',
    label: 'Live prices',
    code: shown(prices),
    prints: `48563.8 48563.9
48564.5 48564.6
48565.9 48566
48568 48568.1
48570.8 48570.9
48573.6 48574.4
48575.7 48575.8`,
    note: 'The best bid and ask, for as long as the program runs. No key and no account needed: prices are public.',
  },
  {
    runs: 'chart',
    label: 'A chart',
    code: shown(chart),
    note: 'The history and the live candles arrive through the same call, so there is no gap between them. The chart is our other free library.',
  },
  {
    runs: 'order',
    label: 'An order on paper',
    code: shown(order),
    prints: `{
  state: 'accepted',
  id: '3127094415082577920',
  filled: null,
  averagePrice: null,
  exitsRefused: null
}`,
    note: 'An order with its stop loss and its target, in OKX’s demo account. The answer is accepted, refused with the reason, or unknown when the line went dead and nobody could say.',
  },
  {
    runs: 'question',
    label: 'A prediction market',
    code: shown(question),
    prints: `Will the Federal Reserve Hike rates by 25bps
at their January 2027 meeting? · Hike 25bps
Yes 0.86
No 0.14`,
    note: 'You search for a question, and each answer to it is a market of its own, with a book, candles and orders like everything else. A price of 0.86 is 86 cents for a dollar if it comes true.',
  },
]
