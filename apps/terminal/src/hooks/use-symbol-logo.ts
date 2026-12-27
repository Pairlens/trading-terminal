// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useQuery } from '@tanstack/react-query'

import { usePairlens } from '@/lib/pairlens-provider'
import { appServerUrl, resolveUrl } from '@/lib/api'
import { hasAppServer } from '@/lib/auth-client'
import { keepLogo, keptLogo, logoHoldsMs, logoKey } from '@/lib/symbol-logos'

/** Where an asset's logo is. An empty symbol asks nothing. */
export function useSymbolLogo(
  symbol: string,
  assetClass?: string,
): string | null {
  const { pluginManager, pluginsReady } = usePairlens()
  const name = symbol.toLowerCase()
  const cls = assetClass ?? 'crypto'
  const keptAs = logoKey(symbol, assetClass)

  const { data } = useQuery({
    queryKey: ['symbol-logo', name, cls],
    queryFn: async () => {
      // A list of coins may have said it since this row was drawn.
      const known = keptLogo(keptAs)
      if (known) return known.url
      const params: Record<string, unknown> = { symbol }
      if (assetClass) params['assetClass'] = assetClass
      const result = (await pluginManager.execute(
        'market-data:symbol-logo',
        params,
        { market: null },
      )) as { url: string | null }
      // Without the server's own name in it: the same profile may talk to
      // another App Server the next time, and a build without one knows
      // nothing about logos, which is no answer to remember.
      const url = result?.url?.startsWith(`${appServerUrl}/`)
        ? result.url.slice(appServerUrl.length)
        : result?.url || null
      if (hasAppServer) keepLogo(keptAs, url)
      return url
    },
    select: (url) => resolveUrl(url) ?? null,
    initialData: () => keptLogo(keptAs)?.url,
    initialDataUpdatedAt: () => keptLogo(keptAs)?.at,
    enabled: pluginsReady && symbol.length > 0,
    staleTime: (query) => logoHoldsMs(query.state.data),
    gcTime: 24 * 60 * 60_000, // 24 hours
    retry: false,
  })

  return data ?? null
}
