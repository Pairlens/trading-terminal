// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Every exchange connector, whole, with the network taken off.
 *
 * For a test that sends an order from the app: the plugin is the one that
 * ships, with its manifest, its accounts and its checks, and only the last
 * step hands the request back (see `order-wire.ts`).
 */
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
import { WIRE_CONTRACT } from './order-wire'
import type { Connector } from '../exchange-connector/connector'
import type { Answer } from './fake-hyperliquid'
import type { ExchangeAnswer } from './fake-exchange'
import type { WireMessage } from './order-wire'
import type {
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'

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

/** One row of the table of markets the app keeps. */
type Listing = {
  id: string
  symbol: string
  base: string
  quote: string
  active: boolean
  settle?: string
  contractSize?: number
}

export type TappedConnector = {
  market: string
  futures: boolean
  /** What its own library calls it: its list of markets lies under this. */
  exchangeId: string
  /** The one pair it lists. */
  pair: string
  /** That pair as the app's own table of markets has it. */
  listing: Listing
  /** Coins in one contract of it. */
  contract: number
  /** An account there, in the form this exchange takes. */
  account: { apiKey: string; apiSecret: string; passphrase?: string }
  manifest: PluginManifest
  create: (manifest: PluginManifest) => PluginInstance
  /** What it says to each question. */
  answers: Record<string, Answer | ExchangeAnswer>
  /** What it has sent so far, in order. */
  sent: Array<WireMessage>
}

/** It counts coins, so a contract is one. */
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

/** How each of them spells BTC against its quote, where it is not `BTCUSDT`. */
const MARKET_IDS: Record<string, string> = {
  okx: 'BTC-USDT',
  gate: 'BTC_USDT',
  kucoin: 'BTC-USDT',
  bitvavo: 'BTC-EUR',
  coinbase: 'BTC-USD',
  cryptocom: 'BTC_USD',
  htx: 'btcusdt',
  bitfinex: 'tBTCUST',
  upbit: 'USDT-BTC',
  'okx-futures': 'BTC-USDT-SWAP',
  'kucoin-futures': 'XBTUSDTM',
  'kraken-futures': 'PF_XBTUSD',
}

const QUOTES: Record<string, string> = {
  bitvavo: 'EUR',
  coinbase: 'USD',
  cryptocom: 'USD',
  'kraken-futures': 'USD',
}

function listingOf(
  market: string,
  quote: string,
  futures: boolean,
  contractSize: number,
): Listing {
  return {
    id: MARKET_IDS[market] ?? `BTC${quote}`,
    symbol: futures ? `BTC/${quote}:${quote}` : `BTC/${quote}`,
    base: 'BTC',
    quote,
    active: true,
    ...(futures ? { settle: quote, contractSize } : {}),
  }
}

/** Two on one key, and each lists what the other does not. */
function tap(
  { sent, network, answers }: ReturnType<typeof fakeBinance>,
  connector: Connector,
  manifest: PluginManifest,
  account: TappedConnector['account'],
  contract = WIRE_CONTRACT,
): TappedConnector {
  const futures = connector.kind === 'perp'
  const quote = QUOTES[connector.marketId] ?? 'USDT'
  return {
    market: connector.marketId,
    futures,
    exchangeId: connector.file.id,
    pair: futures ? `BTC-${quote}-${quote}` : `BTC-${quote}`,
    listing: listingOf(connector.marketId, quote, futures, contract),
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
  connector: Connector,
  manifest: PluginManifest,
  account: TappedConnector['account'],
) => tap(fake, connector, manifest, account, 1)

const tapOkx = (futures: boolean): TappedConnector =>
  futures
    ? tap(
        fakeOkx(),
        okxFuturesConnector,
        okxFuturesMarketConnectorManifest,
        OKX_ACCOUNT,
      )
    : tap(fakeOkx(), okxConnector, okxMarketConnectorManifest, OKX_ACCOUNT)

const tapKucoin = (futures: boolean): TappedConnector =>
  futures
    ? tap(
        fakeKucoin(),
        kucoinFuturesConnector,
        kucoinFuturesMarketConnectorManifest,
        KUCOIN_ACCOUNT,
      )
    : tap(
        fakeKucoin(),
        kucoinConnector,
        kucoinMarketConnectorManifest,
        KUCOIN_ACCOUNT,
      )

const tapBinance = (futures: boolean): TappedConnector =>
  futures
    ? tapInCoins(
        fakeBinance(),
        binanceFuturesConnector,
        binanceFuturesMarketConnectorManifest,
        BINANCE_ACCOUNT,
      )
    : tapInCoins(
        fakeBinance(),
        binanceConnector,
        binanceMarketConnectorManifest,
        BINANCE_ACCOUNT,
      )

const tapBybit = (futures: boolean): TappedConnector =>
  futures
    ? tapInCoins(
        fakeBybit(),
        bybitFuturesConnector,
        bybitFuturesMarketConnectorManifest,
        BYBIT_ACCOUNT,
      )
    : tapInCoins(
        fakeBybit(),
        bybitConnector,
        bybitMarketConnectorManifest,
        BYBIT_ACCOUNT,
      )

const tapKraken = (futures: boolean): TappedConnector =>
  futures
    ? tapInCoins(
        fakeKraken(),
        krakenFuturesConnector,
        krakenFuturesMarketConnectorManifest,
        KRAKEN_ACCOUNT,
      )
    : tapInCoins(
        fakeKraken(),
        krakenConnector,
        krakenMarketConnectorManifest,
        KRAKEN_ACCOUNT,
      )

const tapCoinbase = (): TappedConnector =>
  tap(
    fakeCoinbase(),
    coinbaseConnector,
    coinbaseMarketConnectorManifest,
    COINBASE_ACCOUNT,
  )

const tapGate = (): TappedConnector =>
  tap(fakeGate(), gateConnector, gateMarketConnectorManifest, GATE_ACCOUNT)

const tapMexc = (): TappedConnector =>
  tap(fakeMexc(), mexcConnector, mexcMarketConnectorManifest, MEXC_ACCOUNT)

const tapBitget = (): TappedConnector =>
  tap(
    fakeBitget(),
    bitgetConnector,
    bitgetMarketConnectorManifest,
    BITGET_ACCOUNT,
  )

const tapHtx = (): TappedConnector =>
  tap(fakeHtx(), htxConnector, htxMarketConnectorManifest, HTX_ACCOUNT)

const tapCryptocom = (): TappedConnector =>
  tap(
    fakeCryptocom(),
    cryptocomConnector,
    cryptocomMarketConnectorManifest,
    CRYPTOCOM_ACCOUNT,
  )

const tapBitfinex = (): TappedConnector =>
  tap(
    fakeBitfinex(),
    bitfinexConnector,
    bitfinexMarketConnectorManifest,
    BITFINEX_ACCOUNT,
  )

const tapUpbit = (): TappedConnector =>
  tap(fakeUpbit(), upbitConnector, upbitMarketConnectorManifest, UPBIT_ACCOUNT)

const tapBitvavo = (): TappedConnector =>
  tap(
    fakeBitvavo(),
    bitvavoConnector,
    bitvavoMarketConnectorManifest,
    BITVAVO_ACCOUNT,
  )

export function tapConnectors(): Array<TappedConnector> {
  return [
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
