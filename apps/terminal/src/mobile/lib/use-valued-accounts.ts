// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Every connected account with what is in it, as the Accounts page works it
 * out, but priced once a minute.
 *
 * `useAccounts` opens a ticker per held asset and re-renders twice a second,
 * which the phone's screens may not do. This reads the public snapshot that
 * Discover already keeps in the cache and hands it to the same maths, so the
 * two can disagree by a minute and never by a rule: paper stays apart, and a
 * wallet shared by a venue's spot and futures sides is counted once.
 */
import { useMemo, useSyncExternalStore } from 'react'

import type { Account, PriceSource } from '@/lib/accounts/account-values'
import type { BulkQuote } from '@/hooks/use-bulk-ticker-quotes'
import { useAccountSources } from '@/hooks/use-accounts'
import { useBulkTickerQuotes } from '@/hooks/use-bulk-ticker-quotes'
import { useDisplayCurrency } from '@/hooks/use-display-currency'
import {
  priceSources,
  sourceKey,
  valueAccounts,
} from '@/lib/accounts/account-values'
import { getBalances, subscribeBalances } from '@/stores/balances-store'

/** Only a name here: the snapshot has one price per pair, not per venue. */
const REFERENCE = 'snapshot'

/** The snapshot's price for a pair, in dollars for one written in dollars. */
function snapshotPrice(
  { pair }: PriceSource,
  quotes: ReadonlyMap<string, BulkQuote>,
): number | null {
  const quote =
    quotes.get(pair) ??
    (pair.endsWith('-USD') ? quotes.get(`${pair}T`) : undefined)
  return quote && quote.price > 0 ? quote.price : null
}

export type ValuedAccounts = {
  /** Real money, worth most first. */
  real: Array<Account>
  paper: Array<Account>
  /** What a dollar is in the reader's currency. Null while nobody quotes it. */
  rate: number | null
  currency: string
  symbol: string
}

export function useValuedAccounts(): ValuedAccounts {
  const sources = useAccountSources()
  const quotes = useBulkTickerQuotes()
  const balances = useSyncExternalStore(
    subscribeBalances,
    getBalances,
    getBalances,
  )
  const { currency, symbol } = useDisplayCurrency()

  return useMemo(() => {
    const prices = new Map<string, number>()
    for (const source of priceSources(sources, balances, REFERENCE)) {
      const price = snapshotPrice(source, quotes)
      if (price !== null) prices.set(sourceKey(source), price)
    }
    const accounts = valueAccounts(sources, balances, prices, REFERENCE)
    return {
      real: accounts.filter((account) => !account.paper),
      paper: accounts.filter((account) => account.paper),
      rate:
        currency === 'USD'
          ? 1
          : (quotes.get(`USDT-${currency}`)?.price ?? null),
      currency,
      symbol,
    }
  }, [sources, balances, quotes, currency, symbol])
}
