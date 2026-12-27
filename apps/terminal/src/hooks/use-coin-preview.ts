// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the coin preview reads beyond the row it opened from.
 *
 * Nearly everything on it came with the list. Two things did not, and both are
 * paid for out of the per-IP budget that the swap ticket spends as well: the
 * chart, asked for once a coin has been looked at for a moment, and who holds
 * the Legendary coins, asked for once for the whole list.
 */
import { useEffect, useMemo, useState } from 'react'
import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query'

import type {
  LaunchpadChart,
  LaunchpadHolders,
  LaunchpadListing,
  LaunchpadToken,
} from '@pairlens/shared/instrument-types'
import type { PluginManager } from '@pairlens/plugin-system/manager'

import type { LookAlikes } from '@/lib/memecoins/coin-facts'
import { usePairlens } from '@/lib/pairlens-provider'
import { lookAlikesOf } from '@/lib/memecoins/coin-facts'

/** Rows that are only passed on the way to another ask for nothing. */
const SETTLE_MS = 140
/** The list itself moves every twenty seconds, and so does its price. */
const CHART_REFRESH_MS = 20_000
/** Who holds a coin of a billion dollars does not change by the minute. */
const HOLDERS_STALE_MS = 300_000

function useSettled(value: string): boolean {
  const [settled, setSettled] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), SETTLE_MS)
    return () => clearTimeout(timer)
  }, [value])
  return settled === value
}

export type CoinChartState =
  | { state: 'waiting' }
  /** There is none, or its source did not answer. */
  | { state: 'none' }
  /** `at` is when it was read: the bars run up to then. */
  | { state: 'ready'; chart: LaunchpadChart; at: number }

/** The bars of a coin: one answer for its card and for the line on its row. */
export function coinChartQuery(
  pluginManager: PluginManager,
  { address, chain, createdAt }: LaunchpadToken,
) {
  return queryOptions({
    queryKey: ['launchpad-chart', chain, address],
    queryFn: async (): Promise<LaunchpadChart | null> => {
      const result = await pluginManager.execute(
        'market-data:launchpad',
        {
          action: 'chart',
          address,
          createdAt,
        },
        { market: null },
      )
      return (result as LaunchpadChart | null) ?? null
    },
    staleTime: CHART_REFRESH_MS / 2,
    // A second try is another request out of the ticket's budget.
    retry: false,
  })
}

export function useCoinChart(token: LaunchpadToken): CoinChartState {
  const { pluginManager, pluginsReady } = usePairlens()
  const settled = useSettled(token.address)
  const { data, dataUpdatedAt, status } = useQuery({
    ...coinChartQuery(pluginManager, token),
    enabled: pluginsReady && settled && token.stage !== 'legendary',
    refetchInterval: CHART_REFRESH_MS,
  })
  return useMemo(() => {
    if (data) {
      return data.bars.length > 0
        ? { state: 'ready', chart: data, at: dataUpdatedAt }
        : { state: 'none' }
    }
    return status === 'pending' ? { state: 'waiting' } : { state: 'none' }
  }, [data, dataUpdatedAt, status])
}

export type LegendHolders = {
  /** The row with who holds it filled in, where anybody knows. */
  withHolders: (token: LaunchpadToken) => LaunchpadToken
  /** Whether the answer for this one is still on its way. */
  isChecking: (token: LaunchpadToken) => boolean
}

/** Solana only: no other chain has a source for it that needs no key. */
export function useLegendHolders(
  tokens: ReadonlyArray<LaunchpadToken>,
  /** Somebody is looking at the list. */
  wanted: boolean,
): LegendHolders {
  const { pluginManager, pluginsReady } = usePairlens()
  const addresses = useMemo(
    () =>
      tokens
        .filter((t) => t.stage === 'legendary' && t.chain === 'solana')
        .map((t) => t.address)
        .sort(),
    [tokens],
  )
  const enabled = pluginsReady && wanted && addresses.length > 0
  const { data, status } = useQuery({
    queryKey: ['launchpad-holders', addresses.join(',')],
    enabled,
    queryFn: async (): Promise<Record<string, LaunchpadHolders>> => {
      const result = await pluginManager.execute(
        'market-data:launchpad',
        {
          action: 'audits',
          addresses,
        },
        { market: null },
      )
      return (result as Record<string, LaunchpadHolders> | null) ?? {}
    },
    staleTime: HOLDERS_STALE_MS,
    retry: false,
  })
  return useMemo(
    () => ({
      withHolders: (token) => {
        const known =
          token.stage === 'legendary' && token.chain === 'solana'
            ? data?.[token.address]
            : undefined
        return known ? { ...token, ...known } : token
      },
      isChecking: (token) =>
        status === 'pending' &&
        token.stage === 'legendary' &&
        token.chain === 'solana',
    }),
    [data, status],
  )
}

const LAUNCH_STAGES = ['new', 'graduating', 'graduated'] as const

/**
 * Coins with this one's name or picture in the lists that are loaded now.
 * Null for a coin that outlived its cycle: everything is a copy of DOGE.
 */
export function useLookAlikes(token: LaunchpadToken): LookAlikes | null {
  const queryClient = useQueryClient()
  // Read, not subscribed to: the card draws again when its own list does.
  return useMemo(() => {
    if (token.stage === 'legendary') return null
    const board = LAUNCH_STAGES.flatMap(
      (stage) =>
        queryClient.getQueryData<LaunchpadListing | null>(['launchpad', stage])
          ?.tokens ?? [],
    )
    return lookAlikesOf(token, board)
  }, [queryClient, token])
}
