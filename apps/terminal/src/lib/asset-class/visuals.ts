// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What each asset class LOOKS like — one table, read by every surface that
 * names a class.
 *
 * Spot, perps, on-chain pools, launchpad tokens, equities, event contracts and
 * NFT collections behave like seven different products: they settle
 * differently, they carry different risk, and
 * an order means a different thing on each. The terminal used to leave that
 * distinction implicit in the symbol's shape ('BTC-USDT' vs 'AAPL'), which is
 * a rule you have to already know to read. So each class gets a fixed hue, a
 * fixed icon and a fixed short label, and every surface that mentions a class
 * spends the same three: the pair badge in the trade header, the Discovery
 * tabs, the markets scanner chips. Learn the colour on one screen, recognise
 * it on the next.
 *
 * The hues are CSS tokens (`--asset-*` in @pairlens/design-system), NOT theme
 * tokens: a theme repainting them would unteach the association it took a
 * session to build. That package's tests keep every pair far enough apart to
 * read at 10px, and nothing here ships colour alone — every consumer draws the
 * label or the icon beside it, which is what keeps the meaning available
 * without colour vision.
 *
 * A pure leaf module: no React, no i18n runtime, no plugin registry. It hands
 * back class-name strings and literal translation keys, so it is testable and
 * so the i18n orphan audit can see the keys.
 */
import type { Hue } from '@pairlens/design-system/classes'
import type { InstrumentClass } from '@pairlens/shared/market-ref'

export type AssetClassVisual = {
  /** Short badge label: SPOT, PERP, DEX, STOCK, EVENT, NFT. */
  labelKey: string
  /**
   * The class spelled out, for tooltips and screen readers. Deliberately the
   * Discovery tab's own key: the tab and the badge must never end up calling
   * the same class two different things in the same language.
   */
  nameKey: string
  /** One line on what the class IS — the tooltip body that does the teaching. */
  descriptionKey: string
  /** Lucide icon name, the same one the Discovery tab and the scanner chip use. */
  icon: string
  /**
   * Tailwind class names, written out in full because Tailwind reads source
   * text: `text-asset-${cls}` compiles to nothing at all.
   */
  /** The class colour as words or a line icon, readable on a panel. */
  text: string
  /**
   * The solid block with ink on it: the chosen tab, the badge, the instrument
   * you are trading. A choice is filled, never tinted and never outlined.
   */
  fill: string
  /** A wash behind something that is not a choice, like a lit table row. */
  bg: string
  /** The same colour as a design-system hue, for `chip({ hue })` and friends. */
  hue: Hue
}

export const ASSET_CLASS_VISUALS: Readonly<
  Record<InstrumentClass, AssetClassVisual>
> = {
  spot: {
    labelKey: 'assetClass.spot',
    nameKey: 'discovery.sections.spot',
    descriptionKey: 'assetClass.spotDescription',
    icon: 'Bitcoin',
    text: 'text-asset-spot-text',
    fill: 'bg-asset-spot text-ink',
    bg: 'bg-asset-spot/15',
    hue: 'asset-spot',
  },
  perp: {
    labelKey: 'assetClass.perp',
    nameKey: 'discovery.sections.perp',
    descriptionKey: 'assetClass.perpDescription',
    icon: 'Layers',
    text: 'text-asset-perp-text',
    fill: 'bg-asset-perp text-ink',
    bg: 'bg-asset-perp/15',
    hue: 'asset-perp',
  },
  dex: {
    labelKey: 'assetClass.dex',
    nameKey: 'discovery.sections.dex',
    descriptionKey: 'assetClass.dexDescription',
    icon: 'Flame',
    text: 'text-asset-dex-text',
    fill: 'bg-asset-dex text-ink',
    bg: 'bg-asset-dex/15',
    hue: 'asset-dex',
  },
  memecoin: {
    labelKey: 'assetClass.memecoin',
    nameKey: 'discovery.sections.memecoin',
    descriptionKey: 'assetClass.memecoinDescription',
    icon: 'Dog',
    text: 'text-asset-memecoin-text',
    fill: 'bg-asset-memecoin text-ink',
    bg: 'bg-asset-memecoin/15',
    hue: 'asset-memecoin',
  },
  stocks: {
    labelKey: 'assetClass.stocks',
    nameKey: 'discovery.sections.stocks',
    descriptionKey: 'assetClass.stocksDescription',
    icon: 'TrendingUp',
    text: 'text-asset-stocks-text',
    fill: 'bg-asset-stocks text-ink',
    bg: 'bg-asset-stocks/15',
    hue: 'asset-stocks',
  },
  nft: {
    labelKey: 'assetClass.nft',
    nameKey: 'discovery.sections.nft',
    descriptionKey: 'assetClass.nftDescription',
    icon: 'Gem',
    text: 'text-asset-nft-text',
    fill: 'bg-asset-nft text-asset-nft-foreground',
    bg: 'bg-asset-nft/15',
    hue: 'asset-nft',
  },
  prediction: {
    labelKey: 'assetClass.prediction',
    nameKey: 'discovery.sections.prediction',
    descriptionKey: 'assetClass.predictionDescription',
    icon: 'Vote',
    text: 'text-asset-prediction-text',
    fill: 'bg-asset-prediction text-ink',
    bg: 'bg-asset-prediction/15',
    hue: 'asset-prediction',
  },
}

export function assetClassVisual(cls: InstrumentClass): AssetClassVisual {
  return ASSET_CLASS_VISUALS[cls]
}
