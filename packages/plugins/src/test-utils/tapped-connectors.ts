// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Every exchange connector on ccxt, whole, with the network taken off.
 *
 * For a test that sends an order from the app: the plugin is the one that
 * ships, with its manifest, its accounts and its checks, and only the last
 * step hands the request back (see `order-wire.ts`).
 */
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { createCcxtConnectorPlugin } from '../ccxt-connector'
import { createCcxtFuturesConnectorPlugin } from '../ccxt-futures-connector'
import { READ_NOT_SENT, tapVenue, wireMarket, wirePair } from './order-wire'
import type { WireMessage } from './order-wire'
import type { CcxtVenueConfig } from '../ccxt-connector/types'
import type { CcxtFuturesVenueConfig } from '../ccxt-futures-connector/futures-types'
import type {
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'

const SRC = join(import.meta.dir, '..')

/** A paper order goes nowhere here, and never to the real market. */
export const NO_PAPER = new Set([
  'bitfinex',
  'bitvavo',
  'htx',
  'kucoin-futures',
  'mexc',
  'upbit',
])

/** What each of them says to one. */
export const NOWHERE_TO_PRACTISE = 'environment: switch this credential to live'

export type TappedConnector = {
  market: string
  futures: boolean
  exchangeId: string
  /** The one pair it lists. */
  pair: string
  /** That pair as the app's own table of markets has it. */
  listing: ReturnType<typeof wireMarket>
  manifest: PluginManifest
  create: (manifest: PluginManifest) => PluginInstance
  /** What it has sent so far, in order. */
  sent: Array<WireMessage>
}

/** The venue files, so a new one is picked up without anyone adding it. */
export function venueFiles(futures: boolean): Array<string> {
  const dir = futures ? 'ccxt-futures-connector' : 'ccxt-connector'
  return readdirSync(join(SRC, dir, 'venues'))
    .filter((file) => !/-(regions|exchange)\.ts$/.test(file))
    .map((file) => join(SRC, dir, 'venues', file))
}

async function tap(file: string, futures: boolean): Promise<TappedConnector> {
  const module = Object.entries((await import(file)) as Record<string, unknown>)
  const named = (suffix: string) =>
    module.find(([name]) => name.endsWith(suffix))?.[1]
  const venue = named('CcxtVenue') as CcxtVenueConfig | CcxtFuturesVenueConfig
  const { venue: tapped, sent } = tapVenue(venue, {
    futures,
    // Leverage is set on the account before the order goes. The order itself
    // is still read and not sent.
    answer: (message) => {
      if (/leverage/i.test(message.path)) return {}
      throw new Error(READ_NOT_SENT)
    },
  })
  return {
    market: venue.marketId,
    futures,
    exchangeId: venue.exchangeId,
    pair: wirePair(venue, futures),
    listing: wireMarket(venue, futures),
    manifest: named('ConnectorManifest') as PluginManifest,
    create: (manifest) =>
      futures
        ? createCcxtFuturesConnectorPlugin(
            tapped as CcxtFuturesVenueConfig,
            manifest,
          )
        : createCcxtConnectorPlugin(tapped, manifest),
    sent,
  }
}

export function tapConnectors(): Promise<Array<TappedConnector>> {
  return Promise.all(
    [false, true].flatMap((futures) =>
      venueFiles(futures).map((file) => tap(file, futures)),
    ),
  )
}
