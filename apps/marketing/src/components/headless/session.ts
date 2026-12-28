// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What the command line answered on 28 December 2026, in two real shells, and
// what can be seen of them at any second of the replay. The answers are in
// src/data/headless-session.json, colours and all: an order book that streams, a
// loop over four coins, and a live order for far too much, on a machine with a
// limit of 100 dollars.
import RECORDED from '@/data/headless-session.json'

/** Something that came out, and how long after the first piece of it. */
type Piece = readonly [at: number, text: string]

interface Step {
  command: string
  /** `screen`: every piece takes the place of the one before it, the way an
   * order book is watched. `lines`: they come one under the other. */
  as: 'screen' | 'lines'
  pieces: ReadonlyArray<Piece>
  /** How long it can be read before the next command, in seconds. */
  stays: number
}

const pieces = (from: Array<Array<number | string>>) =>
  from as unknown as ReadonlyArray<Piece>

/** One stays on an order book while somebody works in the other. */
export const SHELLS: ReadonlyArray<ReadonlyArray<Step>> = [
  [
    {
      command: 'pairlens orderbook --pair BTC-USDT --levels 5 --watch',
      as: 'screen',
      pieces: pieces(RECORDED.book),
      stays: 0,
    },
  ],
  [
    {
      command:
        'for coin in BTC ETH SOL XRP; do pairlens signals --pair $coin-USDT --timeframe 4h | jq -r "[.pair, .regime, .signal.direction // \\"no signal\\"] | @tsv"; done',
      as: 'lines',
      pieces: pieces(RECORDED.loop),
      stays: 2.2,
    },
    {
      command:
        'pairlens order --market kraken --pair BTC-USD --side buy --size 5 --mode live',
      as: 'lines',
      pieces: [[0, RECORDED.refused]],
      stays: 5,
    },
  ],
]

/** Seconds a letter takes to type, and what the shell needs to start. */
const LETTER = 0.022
const STARTS = 0.45

export interface Shown {
  command: string
  /** Everything that came out so far. */
  output: string
}

const timesOf = ({ command, pieces: all, stays }: Step) => {
  const typed = command.length * LETTER
  const answers = typed + STARTS
  return { typed, answers, over: answers + all[all.length - 1][0] + stays }
}

/** How long it takes: until the work in the second one is done. */
export const LENGTH = SHELLS[1].reduce(
  (sum, step) => sum + timesOf(step).over,
  0,
)

/** What is on the screen of a shell at a second of the replay. */
export function screenAt(
  steps: ReadonlyArray<Step>,
  seconds: number,
): ReadonlyArray<Shown> {
  const shown: Array<Shown> = []
  let starts = 0
  for (const step of steps) {
    if (seconds < starts) break
    const { typed, answers, over } = timesOf(step)
    const now = seconds - starts
    const came = step.pieces.filter(([at]) => at <= now - answers)
    shown.push({
      command: step.command.slice(
        0,
        Math.floor((now / typed) * step.command.length),
      ),
      output:
        step.as === 'screen'
          ? (came.at(-1)?.[1] ?? '')
          : came.map(([, text]) => text).join('\n'),
    })
    starts += over
  }
  return shown
}

export interface Span {
  text: string
  colour?: 'red' | 'green'
}

/** The colours a shell is told in `ESC [ 31 m`, as pieces of text. */
export function coloured(text: string): Array<Span> {
  let colour: Span['colour']
  const spans: Array<Span> = []
  // eslint-disable-next-line no-control-regex -- that is what they are
  for (const part of text.split(/(\u001b\[\d+m)/)) {
    if (part.startsWith('\u001b'))
      colour = part.endsWith('[31m')
        ? 'red'
        : part.endsWith('[32m')
          ? 'green'
          : undefined
    else if (part) spans.push(colour ? { text: part, colour } : { text: part })
  }
  return spans
}
