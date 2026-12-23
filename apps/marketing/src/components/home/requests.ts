// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The six requests the box at the top of Home can answer, and how a typed one
// finds its way to one of them.
import type { Asset } from '@/lib/market'
import type { Field } from '@pairlens/design-system/classes'
import { ASSETS, FUNDING, money, reward, study } from '@/lib/market'

export type RequestId =
  'plan' | 'python' | 'exits' | 'funding' | 'odds' | 'board'

export interface PreparedRequest {
  id: RequestId
  /** On the chip. */
  name: string
  hue: Field
  /** What it is about until somebody names another market. */
  asset: Asset
  ask: (name: string) => string
  reply: (asset: Asset) => string
  /** What the assistant did, in the words the terminal uses. */
  did: ReadonlyArray<string>
  /** Typed words that lead here. */
  words: RegExp
}

/** The venue that pays the most to be short, and the one that pays least. */
export function carry(asset: 'BTC' | 'ETH' | 'SOL') {
  const ranked = FUNDING.map(({ venue, rates }) => ({
    venue,
    rate: rates[asset],
  })).sort((a, b) => b.rate - a.rate)
  return { best: ranked[0], worst: ranked[ranked.length - 1] }
}

/** Funding is quoted for coins only. */
export const coinOf = (asset: Asset): 'BTC' | 'ETH' | 'SOL' =>
  asset === 'ETH' || asset === 'SOL' ? asset : 'BTC'

function turns(asset: Asset): string {
  const { trend } = study(asset)
  const count = trend.filter((t, i) => i && t.up !== trend[i - 1].up).length
  const words = ['zero times', 'once', 'twice'][count] ?? `${count} times`
  const now = trend[trend.length - 1].up ? 'up' : 'down'
  return `It is running on this chart now. It has turned ${words} this month and currently reads ${now}.`
}

/** In the order the chips show them, which is also the order they play in. */
export const REQUESTS: ReadonlyArray<PreparedRequest> = [
  {
    id: 'plan',
    name: 'Plan a trade',
    hue: 'iris',
    asset: 'BTC',
    ask: (name) => `Plan a long on ${name} with a stop`,
    reply: (asset) =>
      `The stop goes under the lowest price of the last two days, and the target just below the ten-day high. You risk 1 to make ${reward(asset)}.`,
    did: [
      'Read candles',
      'Drew a stop loss level',
      'Drew a take profit level',
      'Prepared an order',
    ],
    words: /plan|long|buy|trade|chart|bitcoin|btc|eth|sol/i,
  },
  {
    id: 'python',
    name: 'Write Python',
    hue: 'gold',
    asset: 'ETH',
    ask: () => 'Write me a SuperTrend in Python',
    reply: turns,
    did: [
      'Read the SDK reference',
      'Created a new script',
      'Validated the script',
      'Added an indicator',
    ],
    words: /python|indicator|supertrend|script|code/i,
  },
  {
    id: 'exits',
    name: 'Take profit',
    hue: 'green',
    asset: 'SOL',
    ask: (name) => `Take profit on ${name} in three steps`,
    reply: () =>
      'Three take profits and a stop loss are on the canvas. Nothing changes until you commit them.',
    did: ['Read the ticker', 'Read the step reference', 'Created a workflow'],
    words: /profit|exit|step|sell|workflow/i,
  },
  {
    id: 'funding',
    name: 'Compare funding',
    hue: 'orange',
    asset: 'BTC',
    ask: (name) => `Who pays the most to short ${name}?`,
    reply: (asset) =>
      `When funding is positive, longs pay shorts. ${carry(coinOf(asset)).best.venue} pays the most to short ${ASSETS[coinOf(asset)].name}.`,
    did: ['Listed connected venues', 'Read funding and open interest'],
    words: /fund|perp|short|carry/i,
  },
  {
    id: 'odds',
    name: 'Check the odds',
    hue: 'cyan',
    asset: 'BTC',
    ask: () => 'What are the odds of a Fed hike?',
    reply: () =>
      'The market puts a hike at 84.5%. One hundred contracts cost $84.50 and pay $100.00 if it happens.',
    did: ['Searched prediction markets', 'Read the event'],
    words: /fed|odds|rate|predict|poly|kalshi|chance/i,
  },
  {
    id: 'board',
    name: 'Build a board',
    hue: 'magenta',
    asset: 'TSLA',
    ask: () => 'Build me a board for Tesla',
    reply: () =>
      `Tesla, Apple, a watchlist and the session clock are on the board. Tesla is at ${money('TSLA', study('TSLA').close)}.`,
    did: [
      'Listed the panes available',
      'Set the board layout',
      'Created a workspace from this board',
    ],
    words: /tesla|apple|stock|board|pane|layout|workspace/i,
  },
]

/** A trade is the widest net, so it is tried last. */
const BY_WORDS: ReadonlyArray<RequestId> = [
  'python',
  'exits',
  'funding',
  'odds',
  'board',
  'plan',
]

/** The prepared request a typed one is closest to, and the coin it names. */
export function understand(
  typed: string,
): { at: number; asset: Asset } | undefined {
  const id = BY_WORDS.find((candidate) =>
    REQUESTS.find((request) => request.id === candidate)?.words.test(typed),
  )
  if (!id) return
  const at = REQUESTS.findIndex((request) => request.id === id)
  const coin = /eth/i.test(typed)
    ? 'ETH'
    : /sol(ana)?\b/i.test(typed)
      ? 'SOL'
      : /bitcoin|btc/i.test(typed)
        ? 'BTC'
        : undefined
  const asset = id === 'board' ? 'TSLA' : (coin ?? REQUESTS[at].asset)
  return { at, asset }
}

export const SUPERTREND = `from pairlens import indicator, series
from pairlens.ta import supertrend

meta = indicator(
    title='My SuperTrend',
    pane='overlay',
    series=[series.line('trend')],
)

def compute(ctx):
    line, direction = supertrend(
        ctx.high, ctx.low, ctx.close,
        10, 3.0)
    return {'trend': line}`
