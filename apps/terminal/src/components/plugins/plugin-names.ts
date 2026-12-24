// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a plugin is called where there is a logo next to it, and the one line
 * under that.
 *
 * "Binance Market Connector: Direct market data and trading via Binance
 * exchange APIs" is right for a manifest and too much for a tile, twenty times
 * in a row. Under a logo a venue is just its name, and the line says what you
 * get.
 */
import { pluginFamilyOf } from '@pairlens/shared/plugin-families'
import type { PluginManifest } from '@pairlens/plugin-system'
import type { TFunction } from 'i18next'

import { pluginDescription, pluginTitle } from '@/lib/plugin-text'
import { isStandalone } from '@/lib/platform'

const KIND = / (?:Market Connector|DEX Connector|Inference)$/

/** "OKX", "Jupiter", "Groq". Everything else keeps the name it has. */
export function pluginShortName(manifest: PluginManifest): string {
  return KIND.test(manifest.name)
    ? manifest.name.replace(KIND, '')
    : pluginTitle(manifest)
}

/**
 * Shorter still, for the name under an icon in a row that already says what
 * they all are.
 */
export function pluginRowName(manifest: PluginManifest): string {
  return pluginShortName(manifest)
    .replace(/^(?:Pairlens|Google) /, '')
    .replace(
      / (?:Futures|Search|Bridge|Solana RPC|Liquidations|NFT|or custom model|\(Grok\))$/,
      '',
    )
}

/** A venue whose address refuses a browser, seen from a browser. */
export function needsDesktop(manifest: PluginManifest): boolean {
  return manifest.metadata?.['requiresDesktop'] === true && !isStandalone
}

const ACCOUNT_OF: Record<string, string> = {
  'openai-inference': 'OpenAI',
  'anthropic-inference': 'Anthropic',
  'gemini-inference': 'Google',
  'xai-inference': 'xAI',
  'deepseek-inference': 'DeepSeek',
}

/** One line on what it gives you. Falls back to what the author wrote. */
export function pluginLine(manifest: PluginManifest, t: TFunction): string {
  const { id } = manifest
  if (needsDesktop(manifest)) return t('pluginStore.desktopOnly')
  const account = ACCOUNT_OF[id]
  if (account) return t('pluginStore.line.account', { name: account })
  if (id === 'chatgpt-inference') return t('pluginStore.line.chatgpt')
  if (id === 'groq-inference') return t('pluginStore.line.groq')
  if (id === 'openrouter-inference') return t('pluginStore.line.openrouter')
  if (id === 'local-inference') return t('pluginStore.line.local')
  if (id === 'lifi-bridge-connector') return t('pluginStore.line.bridge')
  if (id === 'jupiter-dex-connector') {
    return t('pluginStore.line.bestPrice', { chain: 'Solana' })
  }
  if (id.endsWith('-dex-connector')) {
    return t('pluginStore.line.bestPrice', { chain: pluginShortName(manifest) })
  }
  const can = new Set<string>(manifest.capabilities.map((c) => c.id))
  if (can.has('ai:web-search')) return t('pluginStore.line.webSearch')
  if (id.endsWith('-market-connector') && can.has('trading:orders')) {
    const family = pluginFamilyOf(manifest)
    if (family === 'equities') return t('pluginStore.line.stocks')
    if (family === 'cex-futures') return t('pluginStore.line.perps')
    if (family === 'predictions') return t('pluginStore.line.predictions')
    return t('pluginStore.line.venue')
  }
  return pluginDescription(manifest)
}
