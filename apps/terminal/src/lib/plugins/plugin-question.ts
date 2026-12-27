// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { CallScope } from '@pairlens/plugin-system'
import { aboutPair } from '@/lib/pairs'

const text = (value: unknown): string | null =>
  typeof value === 'string' && value !== '' ? value : null

/**
 * What a plugin's own question is about: the market it names, or else the one
 * its panel shows. An order for OKX goes to OKX, whatever else is on screen.
 */
export function pluginQuestion(
  params: Record<string, unknown>,
  panel: { market: string; pairKey: string } | null,
): CallScope {
  const market = text(params['market'])
  const pair = text(params['pair'])
  if (pair) return aboutPair(market ?? panel?.market ?? '', pair)
  if (market) return { market }
  return panel
    ? { market: panel.market, pair: panel.pairKey }
    : { market: null }
}
