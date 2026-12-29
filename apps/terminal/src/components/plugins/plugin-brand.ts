// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a plugin looks like in the store: its logo, and the letters on a flat
 * tile that stand in when there is none.
 *
 * Keyed by manifest id. A plugin we do not know (a third-party install) gets a
 * hue worked out from its id, so it keeps the same one everywhere.
 */

import { BUNDLED_POSTERS } from './plugin-posters'
import type { RegistryPluginEntry } from '@pairlens/shared/registry-types'

/**
 * Best available brand image for poster art, sharpest first: the high-res
 * poster bundled with the terminal, then the registry entry's `posterImage`
 * (third-party publishers), then the manifest's (usually favicon-sized) icon.
 */
export function pluginPosterSrc(
  entry: RegistryPluginEntry,
): string | undefined {
  return (
    BUNDLED_POSTERS[entry.manifest.id] ??
    entry.posterImage ??
    entry.manifest.icon
  )
}

/**
 * Best available mark for a small list-row icon. The bundled poster wins over
 * `manifest.icon` for the same reason it does on the poster: it is in the
 * bundle, so it renders offline and costs no request to a third-party favicon
 * host on every row of the Installed list.
 */
export function pluginIconSrc(id: string, icon?: string): string | undefined {
  return BUNDLED_POSTERS[id] ?? icon
}

/**
 * The logos that do not fill a square. `fill` is what goes behind one: the
 * colour of its own circle, so the circle becomes the tile. `bare` is a shape
 * with nothing around it, which gets a ground it reads on and room to breathe.
 */
export const MARK_GROUNDS: Record<string, { fill: string; bare?: boolean }> = {
  '/posters/alpaca-market-connector.png': { fill: '#fcd700' },
  '/posters/arbitrum-dex-connector.png': { fill: '#2c374b' },
  '/posters/base-dex-connector.png': { fill: '#0052ff' },
  '/posters/bsc-dex-connector.png': { fill: '#0b0e11' },
  '/posters/coinglass-liquidations.png': { fill: '#000000' },
  '/posters/deribit-options-provider.png': { fill: '#ffffff', bare: true },
  '/posters/groq-inference.png': { fill: '#f43e01' },
  '/posters/jupiter-dex-connector.png': { fill: '#141726' },
  '/posters/kraken-market-connector.png': { fill: '#7132f5' },
  '/posters/opensea-nft-connector.png': { fill: '#0086ff' },
  '/posters/polygon-dex-connector.png': { fill: '#6100ff' },
  // Its arrows are holes in the picture: white behind them, not in the corners.
  '/posters/tavily-search.png': {
    // look-ok: a white disc
    fill: 'radial-gradient(#ffffff 64%, #1f1e1e 65%)',
  },
  '/posters/xai-inference.png': { fill: '#050505' },
  '/posters/binance-market-connector.png': { fill: '#1e2026', bare: true },
  '/posters/bitvavo-market-connector.png': { fill: '#ffffff', bare: true },
  '/posters/coinbase-market-connector.png': { fill: '#ffffff', bare: true },
  '/posters/cryptocom-market-connector.png': { fill: '#ffffff' },
  '/posters/ethereum-dex-connector.png': { fill: '#ffffff', bare: true },
  '/posters/gemini-inference.png': { fill: '#ffffff', bare: true },
  '/posters/hyperliquid-market-connector.png': { fill: '#072723', bare: true },
  '/posters/mexc-market-connector.png': { fill: '#ffffff', bare: true },
}

export type PluginBrand = {
  /** 2 to 3 letters, for a plugin whose picture does not load. */
  mono: string
  /** The brand's own colour: a flat tile behind the letters. */
  tint: string
  /** What the letters are written in on that tile. */
  fg: string
}

const BRANDS: Record<string, PluginBrand> = {
  'pairlens-core': {
    mono: 'PL',
    tint: '#3b6fed',
    fg: '#ffffff',
  },
  'pairlens-intelligence': {
    mono: 'IQ',
    tint: '#8b5cf6',
    fg: '#ffffff',
  },
  'groq-inference': {
    mono: 'GQ',
    tint: '#f55036',
    fg: '#ffffff',
  },
  'alpaca-market-connector': {
    mono: 'AL',
    tint: '#fcd535',
    fg: '#1a1400',
  },
  'okx-market-connector': { mono: 'OKX', tint: '#12161f', fg: '#e8ecf4' },
  'binance-market-connector': { mono: 'BN', tint: '#f0b90b', fg: '#1a1400' },
  'bybit-market-connector': { mono: 'BY', tint: '#f7a600', fg: '#1a1200' },
  'bitvavo-market-connector': { mono: 'BV', tint: '#1f5ef5', fg: '#ffffff' },
  'mexc-market-connector': { mono: 'MX', tint: '#00b897', fg: '#04201a' },
  'kucoin-market-connector': { mono: 'KU', tint: '#20d6a0', fg: '#052018' },
  'gate-market-connector': { mono: 'GT', tint: '#d8314b', fg: '#ffffff' },
  'bitget-market-connector': { mono: 'BG', tint: '#00e0d0', fg: '#06201e' },
  'coinbase-market-connector': { mono: 'CB', tint: '#0052ff', fg: '#ffffff' },
  'kraken-market-connector': { mono: 'KR', tint: '#7132f5', fg: '#ffffff' },
  'htx-market-connector': { mono: 'HTX', tint: '#1e88e5', fg: '#ffffff' },
  'hyperliquid-market-connector': {
    mono: 'HL',
    tint: '#072723',
    fg: '#97fce4',
  },
  'cryptocom-market-connector': { mono: 'CRO', tint: '#0a2c6b', fg: '#ffffff' },
  'bitfinex-market-connector': { mono: 'BFX', tint: '#16b157', fg: '#052015' },
  'upbit-market-connector': { mono: 'UP', tint: '#093687', fg: '#ffffff' },
  'chatgpt-inference': { mono: 'GPT', tint: '#0d0d0d', fg: '#ffffff' },
  'openai-inference': { mono: 'AI', tint: '#10a37f', fg: '#ffffff' },
  'deepseek-inference': { mono: 'DS', tint: '#4d6bfe', fg: '#ffffff' },
  'anthropic-inference': { mono: 'AN', tint: '#d4a27f', fg: '#201509' },
  'openrouter-inference': { mono: 'OR', tint: '#6467f2', fg: '#ffffff' },
  'xai-inference': { mono: 'XAI', tint: '#0b0b0c', fg: '#ffffff' },
  'gemini-inference': { mono: 'GEM', tint: '#4285f4', fg: '#ffffff' },
  'local-inference': { mono: 'LOC', tint: '#475569', fg: '#ffffff' },
  'jupiter-dex-connector': { mono: 'JUP', tint: '#22c55e', fg: '#04140a' },
  'geckoterminal-data-provider': {
    mono: 'GKO',
    tint: '#8bc34a',
    fg: '#0a1704',
  },
  'dexpaprika-data-provider': { mono: 'DXP', tint: '#e11d48', fg: '#ffffff' },
  'dexscreener-data-provider': { mono: 'DXS', tint: '#5c7cfa', fg: '#04091a' },
  'lifi-bridge-connector': { mono: 'LFI', tint: '#f14ba0', fg: '#ffffff' },
  'coinglass-liquidations': { mono: 'CGL', tint: '#111827', fg: '#e8ecf4' },
  'deribit-options-provider': { mono: 'DRB', tint: '#0052ff', fg: '#ffffff' },
  'helius-rpc-provider': { mono: 'HEL', tint: '#e84a27', fg: '#ffffff' },
  'kalshi-market-connector': { mono: 'KAL', tint: '#00d09c', fg: '#04201a' },
  'polymarket-market-connector': {
    mono: 'PLY',
    tint: '#1652f0',
    fg: '#ffffff',
  },
  'exa-search': { mono: 'EXA', tint: '#1f6feb', fg: '#ffffff' },
  'tavily-search': { mono: 'TVL', tint: '#0ea5e9', fg: '#04121a' },
  'basic-symbols': { mono: 'SYM', tint: '#64748b', fg: '#ffffff' },
  'dev-starter': { mono: 'DEV', tint: '#a855f7', fg: '#ffffff' },
  'dev-sync': { mono: 'SYN', tint: '#14b8a6', fg: '#04201c' },
}

/** Per-chain EVM DEX connectors share one visual identity. */
const EVM_DEX_BRAND: PluginBrand = {
  mono: 'EVM',
  tint: '#627eea',
  fg: '#ffffff',
}

/**
 * Pairlens's own plugins wear the product's identity — the asset-class family
 * plugins, the community store, the user's indicators. Only the monogram
 * changes, and it only ever shows if `/logo512.png` fails to load.
 */
const PAIRLENS_MONO: Record<string, string> = {
  'pairlens-predictions': 'PRD',
  'pairlens-cex-futures': 'PRP',
  'pairlens-dex': 'DEX',
  'pairlens-memecoins': 'MEME',
  'memecoin-data-provider': 'MEME',
  'pairlens-equities': 'EQ',
  'pairlens-community': 'CMY',
  'user-indicators': 'PY',
}

function hashHue(id: string): number {
  let hash = 0
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) | 0
  }
  return ((hash % 360) + 360) % 360
}

function monogramFor(name: string): string {
  const words = name
    .replace(/[^\p{L}\p{N} ]/gu, '')
    .split(' ')
    .filter(Boolean)
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase()
  return name.slice(0, 2).toUpperCase()
}

/**
 * Brands that follow from the id rather than being spelled out: every EVM chain
 * connector, every Pairlens-owned plugin, and every perpetual-futures venue,
 * which is the same brand as the spot venue it settles against.
 */
function derivedBrand(id: string): PluginBrand | null {
  if (id.endsWith('-dex-connector')) return EVM_DEX_BRAND
  const mono = PAIRLENS_MONO[id]
  if (mono) return { ...BRANDS['pairlens-core'], mono }
  const spot = id.replace('-futures-market-connector', '-market-connector')
  if (spot !== id && BRANDS[spot]) return BRANDS[spot]
  return null
}

/** Resolve the brand identity for a plugin. Always returns something usable. */
export function pluginBrand(id: string, name: string): PluginBrand {
  const brand = BRANDS[id] ?? derivedBrand(id)
  if (brand) return brand
  return {
    mono: monogramFor(name),
    tint: `oklch(58% .16 ${hashHue(id)})`,
    fg: '#ffffff',
  }
}
