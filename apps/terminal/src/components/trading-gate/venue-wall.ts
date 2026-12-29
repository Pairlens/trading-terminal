// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** The connectors on this build, each with what a country does to it. */
import { venueAccess } from '@pairlens/plugins/venue-access'

import type { VenueAccess } from '@pairlens/plugins/venue-access'
import type { MarketOption } from '@/hooks/use-available-markets'

export type WallTile = {
  id: string
  label: string
  /** The plugin whose logo it wears. */
  mark: string
  access: VenueAccess
  /** Spot trades here, its perpetuals do not. */
  noPerps: boolean
}

/** The chains one wallet trades on are one thing to connect. */
export const EVM_CHAINS = 'evm'
const EVM = new Set(['ethereum', 'base', 'arbitrum', 'bsc', 'polygon'])
const NOT_CEX: Record<string, string> = {
  jupiter: 'jupiter-dex-connector',
  opensea: 'opensea-nft-connector',
}

const spotOf = (id: string) => id.replace(/-futures$/, '')

/**
 * One tile per thing to connect: a venue's perpetuals ride on its spot tile,
 * and the EVM chains share one.
 */
export function wallTiles(
  markets: ReadonlyArray<Pick<MarketOption, 'value' | 'label'>>,
  country: string,
  evmLabel: string,
): Array<WallTile> {
  const ids = new Set(markets.map((m) => m.value))
  const tiles = new Map<string, WallTile>()
  for (const { value, label } of markets) {
    if (spotOf(value) !== value && ids.has(spotOf(value))) continue
    const evm = EVM.has(value)
    const id = evm ? EVM_CHAINS : value
    if (tiles.has(id)) continue
    const access = venueAccess(value, country)
    const perps = `${value}-futures`
    tiles.set(id, {
      id,
      label: evm ? evmLabel : label,
      mark: evm
        ? 'ethereum-dex-connector'
        : (NOT_CEX[value] ?? `${value}-market-connector`),
      access,
      noPerps:
        access.kind !== 'refused' &&
        ids.has(perps) &&
        !['open', 'regional'].includes(venueAccess(perps, country).kind),
    })
  }
  return [...tiles.values()]
}

/** English says "the United States"; other languages build their own way. */
const WITH_ARTICLE =
  /^(United|Netherlands|Philippines|Dominican|Czech|Central African|Bahamas|Maldives|Gambia|Seychelles|Comoros|Solomon|Marshall|Cayman|Cook|Faroe|Falkland|Isle|British|US |U\.S)/

export function placeName(name: string, language: string): string {
  return language.startsWith('en') && WITH_ARTICLE.test(name)
    ? `the ${name}`
    : name
}
