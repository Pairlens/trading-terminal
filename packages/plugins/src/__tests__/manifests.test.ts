// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What each exchange says it is.
 *
 * Plugins that people installed, the account of a key and the venue of a board
 * are all found by what stands here, so a change is one that somebody meant.
 * When it is: `bun run test --update-snapshots`.
 */
import { describe, expect, it } from 'bun:test'
import * as plugins from '../index'

const EXCHANGE =
  /^(binance|bitfinex|bitget|bitvavo|bybit|coinbase|cryptocom|gate|htx|hyperliquid|kalshi|kraken|kucoin|mexc|okx|polymarket|upbit)/i

const named = (end: RegExp) =>
  Object.entries(plugins)
    .filter(([name]) => EXCHANGE.test(name) && end.test(name))
    .sort(([one], [other]) => one.localeCompare(other))

describe('each exchange', () => {
  for (const [name, manifest] of named(/MarketConnectorManifest$/)) {
    it(name, () => expect(manifest).toMatchSnapshot())
  }

  it('is all of them', () => {
    expect(named(/MarketConnectorManifest$/)).toHaveLength(22)
  })
})

describe('what the app knows of it', () => {
  for (const [name, info] of named(/_ADAPTER_INFO$/)) {
    it(name, () => expect(info).toMatchSnapshot())
  }
})
