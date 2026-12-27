// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A question to the instrument catalog, asked of the catalog.
 *
 * The market comes from the question and from nowhere else. An on-chain
 * connector serves `market-data:discovery` for its own chain, so when this was
 * asked about the market on the chart, a Solana token there answered with its
 * two hundred tokens. The phone's Featured list came back empty, sectors had no
 * members, and a session started on that chart had them for its whole search
 * index.
 */
import type { InstrumentPage } from '@pairlens/shared/instrument-types'
import type {
  CallScope,
  PluginContext,
  PluginInstance,
} from '@pairlens/plugin-system/types'

/** Minimal structural view of the plugin manager, so a test can be one. */
export type CatalogManager = {
  getPluginsForCapability: (
    capability: 'market-data:discovery',
    market: string,
  ) => Array<Pick<PluginInstance, 'execute'>>
  contextFor: (scope: CallScope) => PluginContext
}

export async function askCatalog(
  manager: CatalogManager,
  params: Record<string, unknown>,
): Promise<InstrumentPage> {
  const market = typeof params['market'] === 'string' ? params['market'] : ''
  // An empty market is a market nobody names, so only those that serve any.
  const line = manager.getPluginsForCapability('market-data:discovery', market)
  let refusal: unknown = new Error('Nothing here serves the instrument catalog')
  for (const [index, plugin] of line.entries()) {
    try {
      return (await plugin.execute({
        capability: 'market-data:discovery',
        params,
        context: manager.contextFor({ market }),
      })) as InstrumentPage
    } catch (err) {
      if (index === 0) refusal = err
    }
  }
  throw refusal
}
