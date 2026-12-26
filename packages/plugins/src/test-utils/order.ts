// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * An order that states everything a connector asks for, so a test only writes
 * the part it is about. See `readOrder` in `@pairlens/market-engine`.
 */
import type { PluginInstance } from '@pairlens/plugin-system/types'

/** The market id a connector trades under, from its own manifest. */
export function marketOf({ manifest }: Pick<PluginInstance, 'manifest'>) {
  return (
    manifest.capabilities.find(({ id }) => id === 'trading:orders')
      ?.markets?.[0] ?? ''
  )
}

export function statedOrder(
  plugin: Pick<PluginInstance, 'manifest'>,
  order: Record<string, unknown>,
): Record<string, unknown> {
  return {
    action: 'place',
    market: marketOf(plugin),
    pair: 'BTC-USDT',
    side: 'buy',
    type: 'market',
    size: '0.001',
    tgtCcy: 'base_ccy',
    // On a paper account this stays paper: a connector signs with the mode of
    // the account.
    mode: 'live',
    ...order,
  }
}
