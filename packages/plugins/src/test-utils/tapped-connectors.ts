// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Every exchange connector, whole, with the network taken off.
 *
 * For a test that sends an order from the app: the plugin is the one that
 * ships, with its manifest, its accounts and its checks, and only the last
 * step hands the request back (see `order-wire.ts`).
 */
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { createCcxtConnectorPlugin } from '../ccxt-connector'
import { createCcxtFuturesConnectorPlugin } from '../ccxt-futures-connector'
import {
  binanceConnector,
  binanceFuturesConnector,
  binanceFuturesMarketConnectorManifest,
  binanceMarketConnectorManifest,
} from '../exchange-connector/binance'
import {
  bybitConnector,
  bybitFuturesConnector,
  bybitFuturesMarketConnectorManifest,
  bybitMarketConnectorManifest,
} from '../exchange-connector/bybit'
import {
  hyperliquidConnector,
  hyperliquidMarketConnectorManifest,
} from '../exchange-connector/hyperliquid'
import {
  krakenConnector,
  krakenFuturesConnector,
  krakenFuturesMarketConnectorManifest,
  krakenMarketConnectorManifest,
} from '../exchange-connector/kraken'
import {
  coinbaseConnector,
  coinbaseMarketConnectorManifest,
} from '../exchange-connector/coinbase'
import {
  gateConnector,
  gateMarketConnectorManifest,
} from '../exchange-connector/gate'
import {
  kucoinConnector,
  kucoinFuturesConnector,
  kucoinFuturesMarketConnectorManifest,
  kucoinMarketConnectorManifest,
} from '../exchange-connector/kucoin'
import {
  bitgetConnector,
  bitgetMarketConnectorManifest,
} from '../exchange-connector/bitget'
import {
  bitfinexConnector,
  bitfinexMarketConnectorManifest,
} from '../exchange-connector/bitfinex'
import {
  bitvavoConnector,
  bitvavoMarketConnectorManifest,
} from '../exchange-connector/bitvavo'
import {
  cryptocomConnector,
  cryptocomMarketConnectorManifest,
} from '../exchange-connector/cryptocom'
import {
  htxConnector,
  htxMarketConnectorManifest,
} from '../exchange-connector/htx'
import {
  mexcConnector,
  mexcMarketConnectorManifest,
} from '../exchange-connector/mexc'
import {
  upbitConnector,
  upbitMarketConnectorManifest,
} from '../exchange-connector/upbit'
import {
  okxConnector,
  okxFuturesConnector,
  okxFuturesMarketConnectorManifest,
  okxMarketConnectorManifest,
} from '../exchange-connector/okx'
import { createConnectorPlugin } from '../exchange-connector/connector'
import { binanceCcxtVenue } from '../ccxt-connector/venues/binance'
import { bybitCcxtVenue } from '../ccxt-connector/venues/bybit'
import { krakenCcxtVenue } from '../ccxt-connector/venues/kraken'
import { coinbaseCcxtVenue } from '../ccxt-connector/venues/coinbase'
import { cryptocomCcxtVenue } from '../ccxt-connector/venues/cryptocom'
import { gateCcxtVenue } from '../ccxt-connector/venues/gate'
import { kucoinCcxtVenue } from '../ccxt-connector/venues/kucoin'
import { bitfinexCcxtVenue } from '../ccxt-connector/venues/bitfinex'
import { bitgetCcxtVenue } from '../ccxt-connector/venues/bitget'
import { bitvavoCcxtVenue } from '../ccxt-connector/venues/bitvavo'
import { htxCcxtVenue } from '../ccxt-connector/venues/htx'
import { mexcCcxtVenue } from '../ccxt-connector/venues/mexc'
import { okxCcxtVenue } from '../ccxt-connector/venues/okx'
import { upbitCcxtVenue } from '../ccxt-connector/venues/upbit'
import { binanceFuturesCcxtVenue } from '../ccxt-futures-connector/venues/binance-futures'
import { bybitFuturesCcxtVenue } from '../ccxt-futures-connector/venues/bybit-futures'
import { krakenFuturesCcxtVenue } from '../ccxt-futures-connector/venues/kraken-futures'
import { kucoinFuturesCcxtVenue } from '../ccxt-futures-connector/venues/kucoin-futures'
import { okxFuturesCcxtVenue } from '../ccxt-futures-connector/venues/okx-futures'
import { BINANCE_ACCOUNT, fakeBinance } from './fake-binance'
import { BYBIT_ACCOUNT, fakeBybit } from './fake-bybit'
import { COINBASE_ACCOUNT, fakeCoinbase } from './fake-coinbase'
import { GATE_ACCOUNT, fakeGate } from './fake-gate'
import { HYPERLIQUID_ACCOUNT, fakeHyperliquid } from './fake-hyperliquid'
import { KRAKEN_ACCOUNT, fakeKraken } from './fake-kraken'
import { KUCOIN_ACCOUNT, fakeKucoin } from './fake-kucoin'
import { BITFINEX_ACCOUNT, fakeBitfinex } from './fake-bitfinex'
import { BITGET_ACCOUNT, fakeBitget } from './fake-bitget'
import { BITVAVO_ACCOUNT, fakeBitvavo } from './fake-bitvavo'
import { CRYPTOCOM_ACCOUNT, fakeCryptocom } from './fake-cryptocom'
import { HTX_ACCOUNT, fakeHtx } from './fake-htx'
import { MEXC_ACCOUNT, fakeMexc } from './fake-mexc'
import { OKX_ACCOUNT, fakeOkx } from './fake-okx'
import { UPBIT_ACCOUNT, fakeUpbit } from './fake-upbit'
import {
  READ_NOT_SENT,
  WIRE_CONTRACT,
  WIRE_CREDENTIALS,
  tapVenue,
  wireMarket,
  wirePair,
} from './order-wire'
import type { Connector } from '../exchange-connector/connector'
import type { Answer } from './fake-hyperliquid'
import type { ExchangeAnswer } from './fake-exchange'
import type { WireMessage } from './order-wire'
import type { CcxtVenueConfig } from '../ccxt-connector/types'
import type { CcxtFuturesVenueConfig } from '../ccxt-futures-connector/futures-types'
import type {
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'

const SRC = join(import.meta.dir, '..')

/** A paper order goes nowhere here, and never to the real market. */
export const NO_PAPER = new Set(['bitvavo'])

/** What each of them says to one. */
export const NOWHERE_TO_PRACTISE = 'environment: switch this credential to live'

/**
 * Where a paper order goes to the real exchange, to be looked over and thrown
 * away. Nothing about the account may change for it.
 */
export const ONLY_LOOKED_AT = new Set([
  'coinbase',
  'kraken',
  'kraken-futures',
  'kucoin',
  'kucoin-futures',
  'mexc',
  'upbit',
])

export type TappedConnector = {
  market: string
  futures: boolean
  /** What its own library calls it: its list of markets lies under this. */
  exchangeId: string
  /** The one pair it lists. */
  pair: string
  /** That pair as the app's own table of markets has it. */
  listing: Partial<ReturnType<typeof wireMarket>>
  /** Coins in one contract of it. */
  contract: number
  /** An account there, in the form this exchange takes. */
  account: { apiKey: string; apiSecret: string; passphrase?: string }
  manifest: PluginManifest
  create: (manifest: PluginManifest) => PluginInstance
  /** What it says to each question, for one on our own library. */
  answers?: Record<string, Answer | ExchangeAnswer>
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
    contract: WIRE_CONTRACT,
    account: WIRE_CREDENTIALS,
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

/** The first one on our own library. It counts coins, so a contract is one. */
function tapHyperliquid(): TappedConnector {
  const { sent, network, answers } = fakeHyperliquid()
  return {
    market: 'hyperliquid',
    futures: true,
    exchangeId: hyperliquidConnector.file.id,
    pair: 'BTC-USDC-USDC',
    listing: {
      id: 'BTC',
      symbol: 'BTC/USDC:USDC',
      base: 'BTC',
      quote: 'USDC',
      settle: 'USDC',
      active: true,
      contractSize: 1,
    },
    contract: 1,
    account: HYPERLIQUID_ACCOUNT,
    manifest: hyperliquidMarketConnectorManifest,
    // Not by the name it is exported under: a test puts this one there instead,
    // and it would call itself for ever.
    create: (manifest) =>
      createConnectorPlugin(hyperliquidConnector, manifest, { network }),
    sent,
    answers,
  }
}

/** Two on one key, and each lists what the other does not. */
function tapOurs(
  { sent, network, answers }: ReturnType<typeof fakeBinance>,
  venue: CcxtVenueConfig | CcxtFuturesVenueConfig,
  connector: Connector,
  manifest: PluginManifest,
  account: TappedConnector['account'],
  contract = WIRE_CONTRACT,
): TappedConnector {
  const futures = connector.kind === 'perp'
  return {
    market: connector.marketId,
    futures,
    exchangeId: connector.file.id,
    pair: wirePair(venue, futures),
    listing: {
      ...wireMarket(venue, futures),
      ...(futures ? { contractSize: contract } : {}),
    },
    contract,
    account,
    manifest,
    create: (each) => createConnectorPlugin(connector, each, { network }),
    sent,
    answers,
  }
}

/** Where one contract is one coin. */
const tapInCoins = (
  fake: ReturnType<typeof fakeBinance>,
  venue: CcxtVenueConfig | CcxtFuturesVenueConfig,
  connector: Connector,
  manifest: PluginManifest,
  account: TappedConnector['account'],
) => tapOurs(fake, venue, connector, manifest, account, 1)

const tapOkx = (futures: boolean): TappedConnector =>
  futures
    ? tapOurs(
        fakeOkx(),
        okxFuturesCcxtVenue,
        okxFuturesConnector,
        okxFuturesMarketConnectorManifest,
        OKX_ACCOUNT,
      )
    : tapOurs(
        fakeOkx(),
        okxCcxtVenue,
        okxConnector,
        okxMarketConnectorManifest,
        OKX_ACCOUNT,
      )

const tapKucoin = (futures: boolean): TappedConnector =>
  futures
    ? tapOurs(
        fakeKucoin(),
        kucoinFuturesCcxtVenue,
        kucoinFuturesConnector,
        kucoinFuturesMarketConnectorManifest,
        KUCOIN_ACCOUNT,
      )
    : tapOurs(
        fakeKucoin(),
        kucoinCcxtVenue,
        kucoinConnector,
        kucoinMarketConnectorManifest,
        KUCOIN_ACCOUNT,
      )

const tapBinance = (futures: boolean): TappedConnector =>
  futures
    ? tapInCoins(
        fakeBinance(),
        binanceFuturesCcxtVenue,
        binanceFuturesConnector,
        binanceFuturesMarketConnectorManifest,
        BINANCE_ACCOUNT,
      )
    : tapInCoins(
        fakeBinance(),
        binanceCcxtVenue,
        binanceConnector,
        binanceMarketConnectorManifest,
        BINANCE_ACCOUNT,
      )

const tapBybit = (futures: boolean): TappedConnector =>
  futures
    ? tapInCoins(
        fakeBybit(),
        bybitFuturesCcxtVenue,
        bybitFuturesConnector,
        bybitFuturesMarketConnectorManifest,
        BYBIT_ACCOUNT,
      )
    : tapInCoins(
        fakeBybit(),
        bybitCcxtVenue,
        bybitConnector,
        bybitMarketConnectorManifest,
        BYBIT_ACCOUNT,
      )

const tapKraken = (futures: boolean): TappedConnector =>
  futures
    ? tapInCoins(
        fakeKraken(),
        krakenFuturesCcxtVenue,
        krakenFuturesConnector,
        krakenFuturesMarketConnectorManifest,
        KRAKEN_ACCOUNT,
      )
    : tapInCoins(
        fakeKraken(),
        krakenCcxtVenue,
        krakenConnector,
        krakenMarketConnectorManifest,
        KRAKEN_ACCOUNT,
      )

const tapCoinbase = (): TappedConnector =>
  tapOurs(
    fakeCoinbase(),
    coinbaseCcxtVenue,
    coinbaseConnector,
    coinbaseMarketConnectorManifest,
    COINBASE_ACCOUNT,
  )

const tapGate = (): TappedConnector =>
  tapOurs(
    fakeGate(),
    gateCcxtVenue,
    gateConnector,
    gateMarketConnectorManifest,
    GATE_ACCOUNT,
  )

const tapMexc = (): TappedConnector =>
  tapOurs(
    fakeMexc(),
    mexcCcxtVenue,
    mexcConnector,
    mexcMarketConnectorManifest,
    MEXC_ACCOUNT,
  )

const tapBitget = (): TappedConnector =>
  tapOurs(
    fakeBitget(),
    bitgetCcxtVenue,
    bitgetConnector,
    bitgetMarketConnectorManifest,
    BITGET_ACCOUNT,
  )

const tapHtx = (): TappedConnector =>
  tapOurs(
    fakeHtx(),
    htxCcxtVenue,
    htxConnector,
    htxMarketConnectorManifest,
    HTX_ACCOUNT,
  )

const tapCryptocom = (): TappedConnector =>
  tapOurs(
    fakeCryptocom(),
    cryptocomCcxtVenue,
    cryptocomConnector,
    cryptocomMarketConnectorManifest,
    CRYPTOCOM_ACCOUNT,
  )

const tapBitfinex = (): TappedConnector =>
  tapOurs(
    fakeBitfinex(),
    bitfinexCcxtVenue,
    bitfinexConnector,
    bitfinexMarketConnectorManifest,
    BITFINEX_ACCOUNT,
  )

const tapUpbit = (): TappedConnector =>
  tapOurs(
    fakeUpbit(),
    upbitCcxtVenue,
    upbitConnector,
    upbitMarketConnectorManifest,
    UPBIT_ACCOUNT,
  )

const tapBitvavo = (): TappedConnector =>
  tapOurs(
    fakeBitvavo(),
    bitvavoCcxtVenue,
    bitvavoConnector,
    bitvavoMarketConnectorManifest,
    BITVAVO_ACCOUNT,
  )

/** Still there for one more release, and not what the app runs. */
const REPLACED =
  /\/(okx|binance|bybit|kraken|kucoin|coinbase|gate|mexc|bitget|htx|cryptocom|bitfinex|upbit|bitvavo)(-futures)?\.ts$/

export async function tapConnectors(): Promise<Array<TappedConnector>> {
  const onCcxt = [false, true].flatMap((futures) =>
    venueFiles(futures)
      .filter((file) => !REPLACED.test(file))
      .map((file) => tap(file, futures)),
  )
  return [
    ...(await Promise.all(onCcxt)),
    tapOkx(false),
    tapOkx(true),
    tapBinance(false),
    tapBinance(true),
    tapBybit(false),
    tapBybit(true),
    tapKraken(false),
    tapKraken(true),
    tapKucoin(false),
    tapKucoin(true),
    tapCoinbase(),
    tapGate(),
    tapMexc(),
    tapBitget(),
    tapHtx(),
    tapCryptocom(),
    tapBitfinex(),
    tapUpbit(),
    tapBitvavo(),
    tapHyperliquid(),
  ]
}
