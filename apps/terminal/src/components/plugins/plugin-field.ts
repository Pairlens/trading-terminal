// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { pluginFamilyOf } from '@pairlens/shared/plugin-families'
import type { PluginFamilyId } from '@pairlens/shared/plugin-families'
import type { PluginManifest } from '@pairlens/plugin-system'

/**
 * The colour a plugin stands on: the asset class it brings, so Kalshi is the
 * blue of a prediction and Alpaca the green of a stock. What brings no class
 * takes the colour of the store.
 */
const FAMILY_FIELD: Partial<
  Record<PluginFamilyId, { fill: string; dot: string }>
> = {
  'cex-spot': { fill: 'bg-asset-spot text-ink', dot: 'bg-asset-spot' },
  'cex-futures': { fill: 'bg-asset-perp text-ink', dot: 'bg-asset-perp' },
  dex: { fill: 'bg-asset-dex text-ink', dot: 'bg-asset-dex' },
  equities: { fill: 'bg-asset-stocks text-ink', dot: 'bg-asset-stocks' },
  predictions: {
    fill: 'bg-asset-prediction text-ink',
    dot: 'bg-asset-prediction',
  },
  memes: { fill: 'bg-asset-memecoin text-ink', dot: 'bg-asset-memecoin' },
  nfts: {
    fill: 'bg-asset-nft text-asset-nft-foreground',
    dot: 'bg-asset-nft',
  },
  'ai-byok': { fill: 'bg-field-iris text-ink', dot: 'bg-field-iris' },
  core: { fill: 'bg-field-iris text-ink', dot: 'bg-field-iris' },
  intelligence: { fill: 'bg-field-cyan text-ink', dot: 'bg-field-cyan' },
}

export function pluginField(manifest: PluginManifest): string {
  const family = pluginFamilyOf(manifest)
  return (
    (family && FAMILY_FIELD[family]?.fill) || 'bg-(--section-plugins) text-ink'
  )
}

/** The dot next to a family's name, for the ones that are an asset class. */
export function familyDot(family: PluginFamilyId): string | undefined {
  return FAMILY_FIELD[family]?.dot
}
