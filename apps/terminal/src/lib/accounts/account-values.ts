// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What each connected account holds, and what that is worth.
 *
 * `usePortfolioValue` answers for one venue at a time, which is what a ticket
 * needs. The Accounts page asks about all of them at once, and three things
 * are different there:
 *
 *  - Paper money is not money. It is worked out the same way and never added
 *    to anything.
 *  - One account can report from several venues. A key that also signs for the
 *    futures side of its exchange has a margin balance of its own, and one EVM
 *    wallet holds something on every chain. Those add up, except where the
 *    exchange keeps a single wallet for both sides and would be counted twice.
 *  - A token in a wallet is only a name. Anybody can mint one called BTC, so a
 *    wallet's tokens are priced by name only when the chain itself vouches for
 *    it. The rest are listed with their amount and no value.
 */
import type { BalanceRecord } from '@/stores/balances-store'
import { USD_PEGGED } from '@/lib/risk/position-size'

export type AccountKind = 'exchange' | 'wallet' | 'broker'

/** An account as the stores know it. */
export type AccountSource = {
  id: string
  kind: AccountKind
  /** The venue of an exchange or broker, the chain of a wallet. */
  venue: string
  label: string
  paper: boolean
  createdAt: number
}

export type AccountHolding = {
  currency: string
  amount: number
  /** In dollars. Null while nothing has priced it, or nothing can. */
  usd: number | null
}

export type Account = AccountSource & {
  /** Worth most first; what has no price goes last. */
  holdings: Array<AccountHolding>
  usd: number
  /** The venue has told us what is in it. */
  heard: boolean
}

/**
 * Futures sides that report the very wallet their spot side reports: OKX and
 * ByBit keep one unified account behind both.
 */
const ONE_WALLET = new Set(['okx-futures', 'bybit-futures'])

/** Money that is not a dollar, priced as how much of it one dollar buys. */
const FIAT = new Set([
  'EUR',
  'GBP',
  'KRW',
  'TRY',
  'BRL',
  'JPY',
  'AUD',
  'PLN',
  'UAH',
  'ZAR',
  'MXN',
  'ARS',
])

/** Venues that quote more coins in something other than USDT. */
const QUOTE: Partial<Record<string, string>> = {
  alpaca: 'USD',
  bitfinex: 'USD',
  bitvavo: 'EUR',
  coinbase: 'USD',
  kraken: 'USD',
}

/** What a chain's own coins are called in a wallet, and on an exchange. */
const CHAIN_COINS: Partial<Record<string, string>> = {
  SOL: 'SOL',
  WSOL: 'SOL',
  ETH: 'ETH',
  WETH: 'ETH',
  BNB: 'BNB',
  WBNB: 'BNB',
  POL: 'POL',
  WPOL: 'POL',
  WBTC: 'BTC',
  CBBTC: 'BTC',
}

/** A price to follow, and how to read a dollar value from it. */
export type PriceSource = {
  market: string
  pair: string
  /** The price says how much of this a dollar buys. */
  perDollar?: boolean
  /** The price is in this fiat, which has a price of its own. */
  in?: string
}

const fiatSource = (market: string, fiat: string): PriceSource => ({
  market,
  pair: `USDT-${fiat}`,
  perDollar: true,
})

/**
 * Where the price of something an account holds comes from: its own venue, or
 * `reference` when the account has none that quotes coins (a wallet, a key
 * that only trades futures). Null for what is a dollar already, and for what
 * nobody can price by name.
 */
export function priceSource(
  account: Pick<AccountSource, 'kind' | 'venue'>,
  currency: string,
  reference: string,
): PriceSource | null {
  const name = currency.toUpperCase()
  if (USD_PEGGED.has(name)) return null
  if (account.kind === 'wallet') {
    const coin = CHAIN_COINS[name]
    return coin ? { market: reference, pair: `${coin}-USDT` } : null
  }
  const market = account.venue.endsWith('-futures') ? reference : account.venue
  if (FIAT.has(name)) return fiatSource(market, name)
  const quote = QUOTE[market] ?? 'USDT'
  return FIAT.has(quote)
    ? { market, pair: `${name}-${quote}`, in: quote }
    : { market, pair: `${name}-${quote}` }
}

export const sourceKey = (source: PriceSource): string =>
  `${source.market}|${source.pair}`

/** Every price the accounts need, once each. */
export function priceSources(
  accounts: ReadonlyArray<AccountSource>,
  balances: ReadonlyArray<BalanceRecord>,
  reference: string,
): Array<PriceSource> {
  const found = new Map<string, PriceSource>()
  const add = (source: PriceSource) => found.set(sourceKey(source), source)
  for (const account of accounts) {
    for (const balance of balancesOf(account, balances)) {
      const source = priceSource(account, balance.currency, reference)
      if (!source) continue
      add(source)
      if (source.in) add(fiatSource(source.market, source.in))
    }
  }
  return [...found.values()]
}

/** Everything an account reports, from every venue it reaches. */
export function balancesOf(
  account: Pick<AccountSource, 'id'>,
  balances: ReadonlyArray<BalanceRecord>,
): Array<BalanceRecord> {
  const elsewhere = `${account.id}@`
  return balances.filter(
    (b) =>
      b.credentialId === account.id ||
      (b.credentialId.startsWith(elsewhere) && !ONE_WALLET.has(b.market)),
  )
}

function dollarsEach(
  account: AccountSource,
  currency: string,
  reference: string,
  prices: ReadonlyMap<string, number>,
): number | null {
  if (USD_PEGGED.has(currency.toUpperCase())) return 1
  const source = priceSource(account, currency, reference)
  const price = source && prices.get(sourceKey(source))
  if (!source || !price) return null
  if (source.perDollar) return 1 / price
  if (!source.in) return price
  const fiat = prices.get(sourceKey(fiatSource(source.market, source.in)))
  return fiat ? price / fiat : null
}

const byWorth = (a: AccountHolding, b: AccountHolding): number =>
  (b.usd ?? -1) - (a.usd ?? -1) || b.amount - a.amount

/** The same thing held twice is one line. */
export function mergeHoldings(
  lists: ReadonlyArray<ReadonlyArray<AccountHolding>>,
): Array<AccountHolding> {
  const merged = new Map<string, AccountHolding>()
  for (const holding of lists.flat()) {
    const was = merged.get(holding.currency)
    merged.set(
      holding.currency,
      was
        ? {
            currency: was.currency,
            amount: was.amount + holding.amount,
            // A part without a price does not take the rest's away.
            usd:
              was.usd === null && holding.usd === null
                ? null
                : (was.usd ?? 0) + (holding.usd ?? 0),
          }
        : { ...holding },
    )
  }
  return [...merged.values()].sort(byWorth)
}

/** Every account with what it holds, worth most first. */
export function valueAccounts(
  accounts: ReadonlyArray<AccountSource>,
  balances: ReadonlyArray<BalanceRecord>,
  prices: ReadonlyMap<string, number>,
  reference: string,
): Array<Account> {
  return accounts
    .map((account) => {
      const own = balancesOf(account, balances)
      const holdings = mergeHoldings([
        own.map((balance) => {
          const amount = Number(balance.total)
          const each = dollarsEach(account, balance.currency, reference, prices)
          return {
            currency: balance.currency,
            amount,
            usd: each === null ? null : amount * each,
          }
        }),
      ])
      return {
        ...account,
        holdings,
        usd: holdings.reduce((sum, h) => sum + (h.usd ?? 0), 0),
        heard: own.length > 0,
      }
    })
    .sort((a, b) => b.usd - a.usd || a.createdAt - b.createdAt)
}

/**
 * The accounts a panel adds up: the one that is picked, or everything real.
 * Practice money is only ever shown by itself, when it is picked or when there
 * is nothing else.
 */
export function accountsShown(
  accounts: ReadonlyArray<Account>,
  picked: string | undefined,
): Array<Account> {
  const one = accounts.find((account) => account.id === picked)
  if (one) return [one]
  const real = accounts.filter((account) => !account.paper)
  return real.length > 0 ? real : [...accounts]
}

/** `9f3c…e27a`: enough to recognise a key by, never the key. */
export function maskedKey(key: string): string {
  if (!key) return ''
  return key.length >= 8 ? `${key.slice(0, 4)}…${key.slice(-4)}` : '****'
}
