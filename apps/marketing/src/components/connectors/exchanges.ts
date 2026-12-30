// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The seventeen exchanges of @pairlens/fast-exchange-connectors.
// `__tests__/exchanges.test.ts` asks the published package whether all of it is
// true: what each one lists, what a web page may read, and where paper goes.

/** `coins` are bought and sold, `perpetuals` are futures without an end, and a
 * `question` is something people bet on. */
export type Trades = 'coins' | 'perpetuals' | 'questions'

/** What the exchange lets a web page have. An app or a server has it all.
 * `streams` is where a page may listen to live prices, and is refused each of
 * its questions: no list of markets, no history. */
export type Web = 'all' | 'prices' | 'streams' | 'nothing'

/** Where an order goes that is not meant: to a practice site, to the exchange
 * itself to be looked over and thrown away, or nowhere. */
export type Paper = 'site' | 'looks' | 'none'

export interface ExchangeFacts {
  /** The word to import, and the name of its logo. */
  id: string
  name: string
  trades: ReadonlyArray<Trades>
  /** A file of its own for futures, where there is one. */
  futures?: string
  web: Web
  paper: Paper
  /** One sentence for what the columns do not say. */
  note: string
  /** The bitcoin that the demo watches there. */
  quote?: 'USDT' | 'USDC'
}

export const EXCHANGES: ReadonlyArray<ExchangeFacts> = [
  {
    id: 'okx',
    name: 'OKX',
    trades: ['coins', 'perpetuals'],
    web: 'all',
    paper: 'site',
    note: 'Accounts opened in Europe, the US or Australia let no web page in.',
    quote: 'USDT',
  },
  {
    id: 'binance',
    name: 'Binance',
    trades: ['coins', 'perpetuals'],
    futures: 'binance-futures',
    web: 'prices',
    paper: 'site',
    note: 'Paper is its Demo Mode, with a key from demo.binance.com.',
    quote: 'USDT',
  },
  {
    id: 'bybit',
    name: 'ByBit',
    trades: ['coins', 'perpetuals'],
    futures: 'bybit-futures',
    web: 'all',
    paper: 'site',
    note: 'Say that you live in Europe, and it asks ByBit EU.',
    quote: 'USDT',
  },
  {
    id: 'coinbase',
    name: 'Coinbase',
    trades: ['coins'],
    web: 'prices',
    paper: 'looks',
    note: 'Signs in with either kind of key that Coinbase hands out.',
    quote: 'USDT',
  },
  {
    id: 'kraken',
    name: 'Kraken',
    trades: ['coins', 'perpetuals'],
    futures: 'kraken-futures',
    web: 'prices',
    paper: 'looks',
    note: 'Futures run on the new connection. The old one ends in March 2027.',
    quote: 'USDT',
  },
  {
    id: 'hyperliquid',
    name: 'Hyperliquid',
    trades: ['perpetuals'],
    web: 'all',
    paper: 'site',
    note: 'Signs with an API wallet, which can trade and cannot withdraw.',
    quote: 'USDC',
  },
  {
    id: 'bitget',
    name: 'Bitget',
    trades: ['coins'],
    web: 'prices',
    paper: 'site',
    note: 'Classic and unified accounts. It finds out which one a key opens.',
    quote: 'USDT',
  },
  {
    id: 'gate',
    name: 'Gate',
    trades: ['coins'],
    web: 'prices',
    paper: 'site',
    note: 'Paper takes a key of its own, made for the test network.',
    quote: 'USDT',
  },
  {
    id: 'kucoin',
    name: 'KuCoin',
    trades: ['coins', 'perpetuals'],
    futures: 'kucoin-futures',
    web: 'streams',
    paper: 'looks',
    note: 'Paper works with a classic account. A unified one has none.',
    quote: 'USDT',
  },
  {
    id: 'cryptocom',
    name: 'Crypto.com',
    trades: ['coins'],
    web: 'all',
    paper: 'site',
    note: 'Its practice site is for companies that it invites.',
    quote: 'USDT',
  },
  {
    id: 'bitvavo',
    name: 'Bitvavo',
    trades: ['coins'],
    web: 'all',
    paper: 'none',
    note: 'Has nowhere to practise and looks no order over.',
    quote: 'USDC',
  },
  {
    id: 'htx',
    name: 'HTX',
    trades: ['coins'],
    web: 'all',
    paper: 'site',
    note: 'Stops and practice need an app or a server.',
    quote: 'USDT',
  },
  {
    id: 'upbit',
    name: 'Upbit',
    trades: ['coins'],
    web: 'all',
    paper: 'looks',
    note: 'Asks Upbit Indonesia, or the one in Singapore or Thailand if you live there.',
    quote: 'USDT',
  },
  {
    id: 'mexc',
    name: 'MEXC',
    trades: ['coins'],
    web: 'streams',
    paper: 'looks',
    note: 'Takes no stops. Its list of trades is left out, because it gets sides wrong.',
    quote: 'USDT',
  },
  {
    id: 'bitfinex',
    name: 'Bitfinex',
    trades: ['coins'],
    web: 'streams',
    paper: 'site',
    note: 'Paper is a sub-account that you open there yourself.',
    quote: 'USDT',
  },
  {
    id: 'polymarket',
    name: 'Polymarket',
    trades: ['questions'],
    web: 'all',
    paper: 'none',
    note: 'Signs with a wallet, for the account that wallet has there.',
  },
  {
    id: 'kalshi',
    name: 'Kalshi',
    trades: ['questions'],
    web: 'nothing',
    paper: 'site',
    note: 'Paper takes a key of its own from demo.kalshi.co.',
  },
]

export const factsOf = (id: string): ExchangeFacts => {
  const found = EXCHANGES.find((one) => one.id === id)
  if (!found) throw new Error(`No exchange is called ${id}`)
  return found
}

export const logoOf = (id: string) => `/logos/${id}.webp`

export const PACKAGE = '@pairlens/fast-exchange-connectors'
