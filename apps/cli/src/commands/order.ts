// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { createConnector } from '../connector'
import { checkOrderSetup, readCliSetup } from '../cli-config'
import type { OrderResult } from '@pairlens/market-engine/types'

export async function order(args: {
  market: string
  pair: string
  side: 'buy' | 'sell'
  type: 'market' | 'limit'
  size: string
  price?: string
  mode: 'paper' | 'live'
  /** Optional; must match the declared country when given. */
  country?: string
  apiKey: string
  apiSecret: string
  passphrase: string
}): Promise<void> {
  // Same rule as the terminal: no order, paper or live, before `setup`.
  const check = checkOrderSetup(readCliSetup(), args.country)
  if (!check.ok) {
    console.error(
      JSON.stringify({ status: 'setup-required', error: check.error }, null, 2),
    )
    process.exit(1)
  }

  const pluginId = `${args.market}-market-connector`
  const manager = await createConnector(args.market, check.country, args.mode)

  // Sign in. The mode goes with the keys, because that is the one a connector
  // trades with: left out, eight venues without a demo account assume live.
  await manager.activatePlugin(pluginId, {
    apiKey: args.apiKey,
    apiSecret: args.apiSecret,
    passphrase: args.passphrase,
    mode: args.mode,
  })

  manager.setContext({
    market: args.market,
    pair: args.pair,
    mode: args.mode,
  })

  const assetClass = manager
    .getActivePlugins()
    .find((plugin) => plugin.manifest.id === pluginId)?.manifest.metadata?.[
    'assetClass'
  ]
  const result = (await manager.execute('trading:orders', {
    action: 'place',
    market: args.market,
    mode: args.mode,
    pair: args.pair,
    side: args.side,
    type: args.type,
    size: args.size,
    // Coins or shares, and contracts where the exchange counts those.
    tgtCcy:
      assetClass === 'crypto-perp' || assetClass === 'prediction'
        ? 'contracts'
        : 'base_ccy',
    ...(args.price ? { price: args.price } : {}),
  })) as OrderResult

  if (result.success) {
    console.log(
      JSON.stringify({ status: 'accepted', orderId: result.orderId }, null, 2),
    )
  } else {
    console.error(
      JSON.stringify({ status: 'rejected', error: result.error }, null, 2),
    )
    process.exit(1)
  }

  process.exit(0)
}
