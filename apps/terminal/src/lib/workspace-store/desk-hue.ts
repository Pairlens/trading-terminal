// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The colour of a desk: what it trades, the first class it was built for. One
 * that trades a bit of everything has no colour of its own and is drawn in
 * cream (ink in light mode), like everything else that takes no side.
 */
import type { AssetClass } from './types'

export type DeskHue = { fill: string; ink: string }

const HUES: Record<AssetClass, DeskHue> = {
  'crypto-spot': { fill: 'var(--asset-spot)', ink: 'var(--ink)' },
  'crypto-perp': { fill: 'var(--asset-perp)', ink: 'var(--ink)' },
  dex: { fill: 'var(--asset-dex)', ink: 'var(--ink)' },
  memecoins: { fill: 'var(--asset-memecoin)', ink: 'var(--ink)' },
  equities: { fill: 'var(--asset-stocks)', ink: 'var(--ink)' },
  predictions: { fill: 'var(--asset-prediction)', ink: 'var(--ink)' },
  nfts: { fill: 'var(--asset-nft)', ink: 'var(--asset-nft-foreground)' },
  'multi-asset': { fill: 'var(--solid)', ink: 'var(--solid-foreground)' },
}

/** The class a desk is coloured and shelved by. */
export function deskClass(classes: ReadonlyArray<AssetClass>): AssetClass {
  // `in` because a desk somebody shared can carry a class this build never
  // heard of.
  return (
    classes.find((cls) => cls !== 'multi-asset' && cls in HUES) ?? 'multi-asset'
  )
}

export function deskHue(classes: ReadonlyArray<AssetClass>): DeskHue {
  return HUES[deskClass(classes)]
}
