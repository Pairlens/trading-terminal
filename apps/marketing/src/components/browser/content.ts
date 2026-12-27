// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What /browser says: what people keep open for each kind of market, which sites
// a web page may not show, and the questions.
import type { FaqItem } from '@pairlens/design-system'
import type { Field } from '@pairlens/design-system/classes'
import type { Page, Panel } from './sketches'

export interface Pair {
  market: string
  /** What is open in the web panel. */
  opens: string
  text: string
  /** The panel next to it, by its name in the terminal. */
  panel: string
  draws: { panel: Panel; page: Page }
  hue: Field
}

export const PAIRS: ReadonlyArray<Pair> = [
  {
    market: 'Memecoins',
    opens: 'X',
    text: 'Search the ticker and read who is talking, next to who is buying.',
    panel: 'Buy / sell flow',
    draws: { panel: 'flow', page: 'posts' },
    hue: 'magenta',
  },
  {
    market: 'Crypto',
    opens: 'YouTube',
    text: 'Watch an analysis and draw its levels on your own chart.',
    panel: 'Chart',
    draws: { panel: 'candles', page: 'video' },
    hue: 'gold',
  },
  {
    market: 'Stocks',
    opens: 'Reddit',
    text: 'See what r/wallstreetbets is on about before the market opens.',
    panel: 'Level 1',
    draws: { panel: 'quote', page: 'posts' },
    hue: 'green',
  },
  {
    market: 'Predictions',
    opens: 'The match',
    text: 'Watch it live while its odds move.',
    panel: 'Probability chart',
    draws: { panel: 'odds', page: 'video' },
    hue: 'cyan',
  },
  {
    market: 'On-chain',
    opens: 'Etherscan',
    text: 'Look up a wallet without leaving the pool it trades in.',
    panel: 'Pool stats',
    draws: { panel: 'pool', page: 'table' },
    hue: 'iris',
  },
  {
    market: 'Perpetual futures',
    opens: 'TradingView',
    text: 'Keep the ideas you saved there beside a ticket that can trade them.',
    panel: 'Trade Entry',
    draws: { panel: 'ticket', page: 'drawing' },
    hue: 'orange',
  },
]

/** The day the sites below were asked whether another website may show them.
 * Each one answered no in its headers: `X-Frame-Options: SAMEORIGIN` from the
 * first three, `frame-ancestors 'none'` from TradingView. Ask again before
 * changing it: `curl -sI https://x.com`. */
export const ASKED = '27 December 2026'

export const REFUSE = [
  'x.com',
  'reddit.com',
  'youtube.com',
  'tradingview.com',
] as const

export const SAFE: ReadonlyArray<{ promise: string; proof: string }> = [
  {
    promise: 'Pages stay outside.',
    proof:
      'Pairlens takes commands from its own screens only. When a page in the panel tries to give one, the app refuses it.',
  },
  {
    promise: 'Keys stay in the keychain.',
    proof:
      'The desktop app keeps your exchange keys in the keychain of your computer, and no page can ask for them.',
  },
  {
    promise: 'You sign in at the site.',
    proof:
      'Your password for X or Reddit goes to X or Reddit, like in any browser. It never goes to Pairlens.',
  },
]

export const FAQ: ReadonlyArray<FaqItem & { answer: string }> = [
  {
    question: 'Which sites can I open?',
    answer:
      'Any address you can type: X, Reddit, YouTube, TradingView, Dune, Etherscan, your exchange or your notes.',
  },
  {
    question: 'Can I open more than one page?',
    answer:
      'Yes. Add a web panel for each one. They move, resize and stack in tabs like every other panel, and each one keeps its own address in your workspace.',
  },
  {
    question: 'Does it work in the browser version of Pairlens?',
    answer:
      'No, it needs the desktop app for Mac, Windows or Linux. X, Reddit and YouTube refuse to load inside another website, and an app can open them as they are.',
  },
  {
    question: 'What does it cost?',
    answer:
      'Nothing. The desktop app is free, with the web panel in it, and you do not need an account.',
  },
]
