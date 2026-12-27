// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Every connected account with what is in it, live, in your own currency. */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'

import { useDisplayCurrency } from './use-display-currency'
import type { Account, AccountSource } from '@/lib/accounts/account-values'
import type { DisplayCurrency } from '@/lib/settings/display-currencies'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import {
  priceSources,
  sourceKey,
  valueAccounts,
} from '@/lib/accounts/account-values'
import { useMarketData } from '@/lib/market-data-provider'
import { getBalances, subscribeBalances } from '@/stores/balances-store'
import { isBrokerMarket, useCredentialsStore } from '@/stores/credentials-store'
import { useWalletsStore } from '@/stores/wallets-store'

/** It quotes the majors, the chains' own coins and the euro, for anybody. */
const REFERENCE = 'kraken'

/** Prices arrive by the hundred; a page that adds them up needs two a second. */
const REPAINT_MS = 500

export type AccountsView = {
  /** Real money first and worth most first; paper after it. */
  accounts: Array<Account>
  /** What every amount in dollars is multiplied by to be shown. */
  rate: number
  /** The currency the amounts are in, which is dollars until a rate is known. */
  currency: DisplayCurrency
  symbol: string
}

/** The keys and wallets on this device, as the accounts they are. */
export function useAccountSources(): Array<AccountSource> {
  const credentials = useCredentialsStore((s) => s.credentials)
  const wallets = useWalletsStore((s) => s.wallets)
  return useMemo<Array<AccountSource>>(
    () => [
      ...credentials.map((credential) => ({
        id: credential.id,
        kind: isBrokerMarket(credential.market)
          ? ('broker' as const)
          : ('exchange' as const),
        venue: credential.market,
        label: credential.label || credential.market.toUpperCase(),
        paper: credential.mode === 'paper',
        createdAt: credential.createdAt,
      })),
      ...wallets.map((wallet) => ({
        id: wallet.id,
        kind: 'wallet' as const,
        venue: wallet.chain,
        label: wallet.label,
        paper: false,
        createdAt: wallet.createdAt,
      })),
    ],
    [credentials, wallets],
  )
}

export function useAccounts(): AccountsView {
  const { subscribeTicker, availableMarkets, streamVersion } = useMarketData()
  const { markets, defaultMarket } = useAvailableMarkets()
  const { currency: wanted, symbol: wantedSymbol } = useDisplayCurrency()
  const balances = useSyncExternalStore(
    subscribeBalances,
    getBalances,
    getBalances,
  )

  const reference = markets.some((m) => m.value === REFERENCE)
    ? REFERENCE
    : defaultMarket

  const sources = useAccountSources()

  const prices = useRef(new Map<string, number>())
  const [painted, setPainted] = useState(0)
  const repaint = useRef<ReturnType<typeof setTimeout> | null>(null)
  const bump = useCallback(() => {
    repaint.current ??= setTimeout(() => {
      repaint.current = null
      setPainted((n) => n + 1)
    }, REPAINT_MS)
  }, [])

  // One subscription for each price, kept while anything still needs it. A
  // venue that has not started yet gets its turn when it has: asked before
  // that, it answers with nothing, for good.
  const live = useRef(new Map<string, () => void>())
  const stopAll = useCallback(() => {
    for (const stop of live.current.values()) stop()
    live.current.clear()
  }, [])
  // Every stream was let go (the machine slept, the tab was away).
  useEffect(() => stopAll, [stopAll, streamVersion])
  useEffect(() => {
    const needed = priceSources(sources, balances, reference)
    if (wanted !== 'USD') {
      needed.push({ market: reference, pair: `USDT-${wanted}` })
    }
    const keys = new Map(needed.map((source) => [sourceKey(source), source]))
    for (const [key, stop] of live.current) {
      if (keys.has(key)) continue
      stop()
      live.current.delete(key)
      prices.current.delete(key)
    }
    for (const [key, { market, pair }] of keys) {
      if (live.current.has(key)) continue
      if (!availableMarkets.some((m) => m.marketId === market)) continue
      const stop = subscribeTicker(market, pair, (data) => {
        const last = (data as { ticker?: { last?: number } } | null)?.ticker
          ?.last
        if (!last || last <= 0) return
        // The first price is worth showing at once.
        const first = !prices.current.has(key)
        prices.current.set(key, last)
        if (first) setPainted((n) => n + 1)
        else bump()
      })
      live.current.set(key, stop)
    }
  }, [
    availableMarkets,
    balances,
    bump,
    reference,
    sources,
    streamVersion,
    subscribeTicker,
    wanted,
  ])

  useEffect(
    () => () => {
      if (repaint.current) clearTimeout(repaint.current)
      repaint.current = null
    },
    [],
  )

  return useMemo(() => {
    const rate =
      wanted === 'USD'
        ? 1
        : prices.current.get(
            sourceKey({ market: reference, pair: `USDT-${wanted}` }),
          )
    const valued = valueAccounts(sources, balances, prices.current, reference)
    return {
      accounts: [
        ...valued.filter((a) => !a.paper),
        ...valued.filter((a) => a.paper),
      ],
      rate: rate ?? 1,
      // An amount in dollars under a euro sign would be a wrong number.
      currency: rate ? wanted : 'USD',
      symbol: rate ? wantedSymbol : '$',
    }
    // `painted` is the re-run trigger; the prices live in a ref.
  }, [balances, painted, reference, sources, wanted, wantedSymbol])
}
