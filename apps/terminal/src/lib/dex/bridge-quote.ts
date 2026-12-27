// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** One quote from the bridge connector, asked of the plugin itself. */
import type { PluginInstance } from '@pairlens/plugin-system/types'

import type { BridgeQuoteResponse } from '@/lib/dex/bridge-types'
import { getCountrySetting } from '@/lib/region-settings'

/** Built from the call's own market: a bridge names two chains, and neither has to be the one on screen. */
export function bridgeContext(market: string) {
  return {
    pair: '',
    market,
    timeframe: '',
    mode: 'paper' as const,
    country: getCountrySetting(),
  }
}

export type BridgeQuoteRequest = {
  fromMarket: string | null
  toMarket: string | null
  symbol: string | null
  /** Amount in `symbol` units, as typed. Empty or zero disables the query. */
  amount: string
  /** Sender, when a wallet is connected. The connector falls back to a probe address. */
  address: string | null
}

export async function fetchBridgeQuote(
  plugin: PluginInstance | null,
  request: BridgeQuoteRequest,
): Promise<BridgeQuoteResponse | null> {
  if (!plugin || !request.fromMarket || !request.toMarket || !request.symbol) {
    return null
  }
  return (await plugin.execute({
    capability: 'market-data:bridge',
    params: {
      action: 'quote',
      fromMarket: request.fromMarket,
      toMarket: request.toMarket,
      symbol: request.symbol,
      amount: request.amount,
      ...(request.address ? { address: request.address } : {}),
    },
    context: bridgeContext(request.fromMarket),
  })) as BridgeQuoteResponse | null
}
