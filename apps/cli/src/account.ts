// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Signing in to one account at one exchange, for the commands that need one. */
import { aliasOf, createConnector, factsOf } from './connector'
import { readKeys } from './keys'
import { CliError } from './output'
import type { PluginManager } from '@pairlens/plugin-system/manager'
import type { MarketFacts } from './connector'
import type { GivenKeys } from './keys'

export type Mode = 'paper' | 'live'

export type Account = {
  manager: PluginManager
  facts: MarketFacts
  mode: Mode
  /** What a question about this account carries. */
  scope: { market: string; pair: string; mode: Mode }
}

export async function signIn(ask: {
  market: string
  pair?: string
  mode: Mode
  country: string
  keys: GivenKeys
}): Promise<Account> {
  const { market, mode, country } = ask
  const facts = factsOf(market)
  if (facts.orders.length === 0) {
    throw new CliError(
      'error',
      `${facts.name} accounts are wallets, and the command line has none. Connect it in the Pairlens app.`,
    )
  }
  if (!facts.orders.includes(mode)) {
    throw new CliError(
      'error',
      `${facts.name} has no paper trading environment, so there is no paper account to use.`,
    )
  }
  const manager = await createConnector(market, country, {
    ...readKeys(market, aliasOf(market), ask.keys),
    // Said with the keys, because this is the one a connector trades with:
    // left out, the exchanges without a demo account assume live. The country
    // picks the regional host, and an OKX key only works at its own.
    mode,
    country,
  })
  return {
    manager,
    facts,
    mode,
    scope: { market, pair: ask.pair ?? '', mode },
  }
}
