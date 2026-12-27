// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useQuery } from '@tanstack/react-query'

import type { OptionsSummary } from '@pairlens/shared/instrument-types'
import { usePairlens } from '@/lib/pairlens-provider'
import { answererKey } from '@/lib/plugins/answering'
import { getCountrySetting } from '@/lib/region-settings'

const FIVE_MINUTES = 5 * 60_000

export type OptionsRead = {
  data: OptionsSummary | null
  /** Coins somebody lists options on. Empty until that is known. */
  coins: Array<string>
  state: 'loading' | 'ready' | 'none' | 'failed' | 'no-provider'
}

/** What options say about a coin, wherever the coin itself is charted. */
export function useOptionsSummary(coin: string): OptionsRead {
  const { pluginManager, pluginsReady } = usePairlens()
  const provider = pluginsReady
    ? pluginManager.getPluginsForCapability('market-data:options').at(0)
    : undefined
  const ask = (params: Record<string, unknown>) =>
    provider!.execute({
      capability: 'market-data:options',
      params,
      context: { ...pluginManager.getContext(), country: getCountrySetting() },
    })

  const { data: coins } = useQuery({
    queryKey: ['options-coins', provider && answererKey(provider)],
    queryFn: async () => (await ask({ action: 'coins' })) as Array<string>,
    enabled: provider !== undefined,
    staleTime: Infinity,
  })
  const listed = coins?.includes(coin) ?? false

  const { data, isError } = useQuery({
    queryKey: ['options-summary', provider?.manifest.id, coin],
    queryFn: async () => (await ask({ coin })) as OptionsSummary,
    enabled: provider !== undefined && listed,
    staleTime: FIVE_MINUTES,
    refetchInterval: FIVE_MINUTES,
    retry: 1,
    refetchOnWindowFocus: false,
  })

  return {
    data: data ?? null,
    coins: coins ?? [],
    state: !pluginsReady
      ? 'loading'
      : !provider
        ? 'no-provider'
        : coins && !listed
          ? 'none'
          : data
            ? data.expiries.length > 0
              ? 'ready'
              : 'none'
            : isError
              ? 'failed'
              : 'loading',
  }
}
