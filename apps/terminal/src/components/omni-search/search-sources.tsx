// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Who the search asks beyond this device, by name and by logo: the chains, the
 * prediction venues and the server's deep search.
 */
import { useCallback, useState } from 'react'

import { cn } from '@pairlens/ui'

import { PluginIcon } from '@/components/plugins/plugin-icon'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { CLOUD_SOURCE } from '@/hooks/use-instrument-search'
import { DEX_CHAINS } from '@/lib/dex/chain-catalog'

const CLOUD_NAME = 'Pairlens Cloud'

/** A chain by its own name, never by its connector's: Solana, not Jupiter. */
export function useSourceNames(): (id: string) => string {
  const { markets } = useAvailableMarkets()
  return useCallback(
    (id: string) =>
      id === CLOUD_SOURCE
        ? CLOUD_NAME
        : (DEX_CHAINS.find((chain) => chain.market === id)?.displayName ??
          markets.find((market) => market.value === id)?.label ??
          id),
    [markets],
  )
}

export function SourceLogo({
  id,
  className,
}: {
  id: string
  className?: string
}) {
  const { markets } = useAvailableMarkets()
  const [failed, setFailed] = useState(false)
  if (id === CLOUD_SOURCE) {
    return (
      <PluginIcon
        id="pairlens-intelligence"
        name=""
        className={cn('size-5 rounded-full object-cover', className)}
      />
    )
  }
  const src =
    DEX_CHAINS.find((chain) => chain.market === id)?.iconUrl ??
    markets.find((market) => market.value === id)?.iconUrl
  if (!src || failed) {
    return (
      <span
        className={cn(
          'inline-flex size-5 items-center justify-center rounded-full bg-key font-display text-[10px] font-semibold text-foreground',
          className,
        )}
      >
        {id.slice(0, 1).toUpperCase()}
      </span>
    )
  }
  return (
    <img
      src={src}
      alt=""
      onError={() => setFailed(true)}
      className={cn('size-5 rounded-full object-cover', className)}
    />
  )
}
