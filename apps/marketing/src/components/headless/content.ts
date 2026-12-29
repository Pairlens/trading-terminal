// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What /headless says: every command, what the limits do, how to get it, and
// the questions. Every answer here really came back on 28 December 2026 and is
// only laid out so it can be read. `__tests__/content.test.ts` compares the
// commands with the ones of apps/cli.
import type { FaqItem } from '@pairlens/design-system'

export interface Example {
  id: string
  /** What its chip says. */
  name: string
  command: string
  answer: string
}

export interface Command extends Example {
  /** What it is for, in a sentence. */
  does: string
}

/** Work as soon as it is there. */
export const READS: ReadonlyArray<Command> = [
  {
    id: 'ticker',
    name: 'ticker',
    does: 'The price now and the last 24 hours. Add --watch and it streams.',
    command: 'pairlens ticker --pair SOL-USDT',
    answer: `{
  "market": "okx",
  "pair": "SOL-USDT",
  "last": 59.1,
  "bid": 59.09,
  "ask": 59.1,
  "high24h": 61.35,
  "low24h": 58.89,
  "volume24h": 394935.586922,
  "change24h": -1.2531328320802004,
  "ts": 1798432505078
}`,
  },
  {
    id: 'orderbook',
    name: 'orderbook',
    does: 'Bids and asks, best price first. This one streams too.',
    command: 'pairlens orderbook --pair SOL-USDT --levels 3',
    answer: `{
  "market": "okx",
  "pair": "SOL-USDT",
  "bids": [
    [59.08, 249.143682],
    [59.07, 294.808794],
    [59.06, 410.719616]
  ],
  "asks": [
    [59.09, 55.951217],
    [59.1, 247.136734],
    [59.11, 370.942378]
  ],
  "ts": 1798432508109
}`,
  },
  {
    id: 'candles',
    name: 'candles',
    does: 'Price history, up to 5,000 candles, as JSON or CSV.',
    command: 'pairlens candles --pair SOL-USDT --timeframe 1d --limit 2',
    answer: `[
  {
    "ts": 1798300800000,
    "open": 60.04,
    "high": 60.82,
    "low": 59.42,
    "close": 60.76,
    "volume": 264875.247346
  },
  {
    "ts": 1798387200000,
    "open": 60.76,
    "high": 61.35,
    "low": 58.89,
    "close": 59.1,
    "volume": 239866.878028
  }
]`,
  },
  {
    id: 'signals',
    name: 'signals',
    does: 'What the strategies in the terminal make of the chart.',
    command: 'pairlens signals --pair SOL-USDT --timeframe 4h | jq .signal',
    answer: `{
  "strategy": "ema_pullback",
  "direction": "short",
  "confidence": 0.5,
  "regime": "chop",
  "fastEma": 59.970539417878754,
  "slowEma": 60.105044247629074,
  "emaGap": 0.002237829310900565
}`,
  },
  {
    id: 'pairs',
    name: 'pairs',
    does: 'What an exchange lists, the busiest first.',
    command: 'pairlens pairs --market kraken --search SOL --limit 2',
    answer: `[
  {
    "pair": "SOL-USD",
    "price": 59.04,
    "change24h": -1.2048192771084336,
    "volume24h": 17929074.203244936
  },
  {
    "pair": "SOL-EUR",
    "price": 55.28,
    "change24h": -1.0205908683974931,
    "volume24h": 3237443.983010529
  }
]`,
  },
  {
    id: 'markets',
    name: 'markets',
    does: 'All 23 exchanges, and what your key is called for each.',
    command: 'pairlens markets | jq ".[0]"',
    answer: `{
  "market": "okx",
  "name": "OKX",
  "kind": "spot",
  "orders": ["paper", "live"],
  "keys": [
    "OKX_API_KEY",
    "OKX_API_SECRET",
    "OKX_PASSPHRASE"
  ],
  "dataNeedsKeys": false
}`,
  },
]

/** Need a key of the exchange, and `setup` before them. */
export const ACCOUNT: ReadonlyArray<{ name: string; does: string }> = [
  { name: 'balances', does: 'What an account holds' },
  { name: 'positions', does: 'Open positions' },
  { name: 'orders', does: 'Resting orders, and the last ones that closed' },
  { name: 'order', does: 'Places one, on paper unless you say live' },
  { name: 'cancel', does: 'Takes one back' },
  { name: 'setup', does: 'Your country, the checklist and your limits' },
]

/** What stands between a script and the money. */
export const GUARDED: ReadonlyArray<{ promise: string; proof: string }> = [
  {
    promise: 'You say yes first',
    proof:
      'The setup asks for your country and the same checklist as the terminal. It takes answers from a keyboard, not from a script.',
  },
  {
    promise: 'Two limits, in dollars',
    proof:
      'The most for one order, and the most for a day. No flag lifts them. An order it cannot price is not sent.',
  },
  {
    promise: 'Your keys stay yours',
    proof:
      'It reads them from your environment and talks straight to the exchange. There is no server of ours in between.',
  },
]

export const LIMITS: ReadonlyArray<Example> = [
  {
    id: 'allow',
    name: 'Set your limits',
    command: 'pairlens setup --live',
    answer: `Live orders spend real money, and this tool sends them without asking again.
Whatever can run it can send one: a script, or an AI agent you give it to.
Allow live orders from this machine? (y/N): y
Most for one live order, in US dollars: 100
Most for all live orders in 24 hours, in US dollars: 500

Live orders are on: up to $100 each and $500 in 24 hours.`,
  },
  {
    id: 'too-much',
    name: 'Ask for too much',
    command:
      'pairlens order --market kraken --pair BTC-USD --side buy --size 5 --mode live',
    answer: `{
  "status": "over-limit",
  "error": "This order is worth about $241508.50, and the limit on this machine is $100.00 for one live order. Nothing was sent.",
  "worthUsd": 241508.5,
  "maxOrderUsd": 100,
  "maxDayUsd": 500
}`,
  },
  {
    id: 'off',
    name: 'Before you allow it',
    command:
      'pairlens order --market kraken --pair BTC-USD --side buy --size 0.001 --mode live',
    answer: `{
  "status": "live-off",
  "error": "Live orders are off on this machine. A person can switch them on, and set a limit, with \`pairlens setup --live\`."
}`,
  },
]

export const INSTALL = `git clone https://github.com/Pairlens/trading-terminal
cd trading-terminal && bun install
cd apps/cli && bun link
pairlens`

/** Where people put it. */
export const PLACES: ReadonlyArray<{
  title: string
  text: string
  command: string
}> = [
  {
    title: 'In a cron job',
    text: 'A price every five minutes, one line of JSON each.',
    command: '*/5 * * * * pairlens ticker --pair BTC-USDT >> btc.jsonl',
  },
  {
    title: 'In a spreadsheet',
    text: 'A thousand days of Bitcoin, ready to open.',
    command:
      'pairlens candles --pair BTC-USDT --timeframe 1d --limit 1000 --format csv > btc.csv',
  },
  {
    title: 'In your agent’s hands',
    text: 'Tell it that this command exists. It explains the rest itself.',
    command: 'pairlens help',
  },
]

export const FAQ: ReadonlyArray<FaqItem & { answer: string }> = [
  {
    question: 'What does headless mean?',
    answer:
      'Without a window. The pairlens command uses the same exchange connections and the same strategies as the terminal, and answers in text. So it runs where nobody is looking: on a server, in a script, or under an AI agent.',
  },
  {
    question: 'Should I use this or the MCP server?',
    answer:
      'The MCP server lets an agent work in the Pairlens window on your screen: it sees your charts, draws on them and uses the accounts you connected there. Headless needs no window and no screen, has its own keys and limits, and works from any script. You can use both.',
  },
  {
    question: 'Does it need the desktop app or an account?',
    answer:
      'Neither. It runs with Bun, and reading prices needs no key on 22 of the 23 exchanges. Alpaca, for US stocks, asks for one. For orders you need a key of the exchange.',
  },
  {
    question: 'Can an AI agent trade with it?',
    answer:
      'Yes, once you have allowed live orders in the setup, up to the amounts you set. The limits catch mistakes. Whoever can run anything on your computer can also edit them, so give an agent a key without withdrawals, on an account with only the money it may use.',
  },
  {
    question: 'Which exchanges does it reach?',
    answer:
      'All 23 that Pairlens connects to by name: 14 for spot, 6 for futures, Alpaca for US stocks, and Kalshi and Polymarket for predictions. Polymarket is for reading here, because its orders are signed by a wallet.',
  },
  {
    question: 'Do my bots and alerts run in it?',
    answer:
      'They run in the desktop app, which has to stay open for them. The command is for markets and orders.',
  },
  {
    question: 'Where does it run?',
    answer:
      'Wherever Bun does, a small server included. Exchanges still go by where the machine is, and some refuse certain countries.',
  },
]
