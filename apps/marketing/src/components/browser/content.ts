// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What /browser says: what people keep open for each kind of market, what a page
// cannot do, and the questions.
import type { FaqItem } from '@pairlens/design-system'
import type { Field } from '@pairlens/design-system/classes'

export interface Pair {
  market: string
  /** The site to keep open next to it. */
  site: string
  /** Its real mark, `public/logos/site-*.svg`. */
  logo: string
  text: string
  hue: Field
}

export const PAIRS: ReadonlyArray<Pair> = [
  {
    market: 'Memecoins',
    site: 'X',
    logo: 'x',
    text: 'Search the ticker and read who is talking, next to who is buying.',
    hue: 'magenta',
  },
  {
    market: 'Crypto',
    site: 'YouTube',
    logo: 'youtube',
    text: 'Watch an analysis and draw its levels on your own chart.',
    hue: 'gold',
  },
  {
    market: 'Stocks',
    site: 'Reddit',
    logo: 'reddit',
    text: 'See what r/wallstreetbets is on about before the market opens.',
    hue: 'green',
  },
  {
    market: 'Predictions',
    site: 'Twitch',
    logo: 'twitch',
    text: 'Watch the match live while its odds move.',
    hue: 'cyan',
  },
  {
    market: 'On-chain',
    site: 'Etherscan',
    logo: 'etherscan',
    text: 'Look up a wallet without leaving the pool it trades in.',
    hue: 'iris',
  },
  {
    market: 'Perps',
    site: 'TradingView',
    logo: 'tradingview',
    text: 'Keep the ideas you saved there beside a ticket that can trade them.',
    hue: 'orange',
  },
]

/** What the panel does with the page it shows. */
export const KNOWS: ReadonlyArray<{ promise: string; proof: string }> = [
  {
    promise: 'The video comes along.',
    proof:
      'Go to another board, and the press conference you were watching plays on in the corner.',
  },
  {
    promise: 'Coins come with a price.',
    proof:
      'The coins a page talks about are listed under it. Click one, and it is on your chart.',
  },
  {
    promise: 'A window of its own.',
    proof:
      'Move a page to your second screen and keep it on top, with the live price in its title.',
  },
]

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
  {
    promise: 'Fakes do not open.',
    proof:
      'An address that only looks like an exchange or a wallet is stopped, and you get a button to the real one.',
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
      'Yes. A web panel has tabs of its own, and a board holds as many web panels as you like. They move and resize like every other panel.',
  },
  {
    question: 'Does the AI read what I read?',
    answer:
      'Only when you press "Ask about this page". The text of that page then goes to the AI provider you connected, like the rest of your question.',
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
