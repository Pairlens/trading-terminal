// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Which exchanges are asked for their list of markets while nothing happens. */
import { beforeEach, describe, expect, test } from 'bun:test'
import { INSTRUMENTS_INDEX_SCHEMA_VERSION } from '@pairlens/shared/instrument-types'
import { GeoRestrictedError } from '@pairlens/market-engine/errors'
import { writeKept } from '@pairlens/plugins/exchange-connector/market-lists'
import {
  INSTRUMENTS_SNAPSHOT_KV_KEY,
  rebuildLocalInstrumentIndex,
} from '../local-index'
import { fillInstrumentIndex } from '../ttl-fill'
import type { PluginInstance } from '@pairlens/plugin-system/types'

let asked: Array<string> = []

const venue = (market: string, capability: string, answer = () => ({})) =>
  ({
    manifest: {
      capabilities: [
        { id: 'market-data:candles', markets: [market] },
        { id: capability, markets: [market] },
      ],
    },
    execute: (call: { capability: string; params: { action?: string } }) => {
      asked.push([market, call.params.action].filter(Boolean).join(' '))
      return Promise.resolve().then(answer)
    },
  }) as unknown as PluginInstance

const futures = (market: string, answer?: () => object) =>
  venue(market, 'market-data:funding', answer)
const spot = (market: string) => venue(market, 'market-data:ticker-snapshot')

const managerOf = (...plugins: Array<PluginInstance>) => ({
  getActivePlugins: () => plugins,
  execute: () => Promise.resolve({ items: [] }),
})

beforeEach(async () => {
  asked = []
  await writeKept(INSTRUMENTS_SNAPSHOT_KV_KEY, {
    schemaVersion: INSTRUMENTS_INDEX_SCHEMA_VERSION,
    builtAt: 1,
    ccxtVersion: '',
    venues: [],
    pairs: [
      {
        symbol: 'BTC-USDT-USDT',
        base: 'BTC',
        quote: 'USDT',
        settle: 'USDT',
        venues: {
          'binance-futures': 'BTCUSDT',
          'okx-futures': 'BTC-USDT-SWAP',
        },
      },
    ],
  })
  await rebuildLocalInstrumentIndex(managerOf() as never)
})

describe('filling the list of what there is', () => {
  test('a futures exchange the server does not read is asked itself', async () => {
    const all = managerOf(futures('binance-futures'), futures('hyperliquid'))
    await fillInstrumentIndex(all as never, new Set())
    expect(asked).toEqual(['hyperliquid quotes'])
  })

  test('so is one the server knows half of', async () => {
    const all = managerOf(futures('binance-futures'), futures('okx-futures'))
    await fillInstrumentIndex(all as never, new Set())
    expect(asked).toEqual(['okx-futures quotes'])
  })

  test('two spot exchanges at a time, as before', async () => {
    const all = managerOf(spot('one'), spot('two'), spot('three'))
    await fillInstrumentIndex(all as never, new Set())
    expect(asked).toEqual(['one', 'two'])
  })

  test('one that turns this country away is not asked again', async () => {
    const refused = new Set<string>()
    const no = () => {
      throw new GeoRestrictedError('Hyperliquid', 'XX')
    }
    const all = managerOf(futures('hyperliquid', no))
    await fillInstrumentIndex(all as never, refused)
    await fillInstrumentIndex(all as never, refused)
    expect(asked).toEqual(['hyperliquid quotes'])
  })
})
