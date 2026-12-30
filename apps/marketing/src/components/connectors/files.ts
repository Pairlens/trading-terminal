// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The file of each exchange, loaded when somebody presses it and not before.
// Prices only: nobody places an order on this page.
import type { PriceFile } from '@pairlens/fast-exchange-connectors'

export const FILES: Record<string, () => Promise<PriceFile>> = {
  binance: async () =>
    (await import('@pairlens/fast-exchange-connectors/binance')).binancePrices,
  bitfinex: async () =>
    (await import('@pairlens/fast-exchange-connectors/bitfinex'))
      .bitfinexPrices,
  bitget: async () =>
    (await import('@pairlens/fast-exchange-connectors/bitget')).bitgetPrices,
  bitvavo: async () =>
    (await import('@pairlens/fast-exchange-connectors/bitvavo')).bitvavoPrices,
  bybit: async () =>
    (await import('@pairlens/fast-exchange-connectors/bybit')).bybitPrices,
  coinbase: async () =>
    (await import('@pairlens/fast-exchange-connectors/coinbase'))
      .coinbasePrices,
  cryptocom: async () =>
    (await import('@pairlens/fast-exchange-connectors/cryptocom'))
      .cryptocomPrices,
  gate: async () =>
    (await import('@pairlens/fast-exchange-connectors/gate')).gatePrices,
  htx: async () =>
    (await import('@pairlens/fast-exchange-connectors/htx')).htxPrices,
  hyperliquid: async () =>
    (await import('@pairlens/fast-exchange-connectors/hyperliquid'))
      .hyperliquidPrices,
  kalshi: async () =>
    (await import('@pairlens/fast-exchange-connectors/kalshi')).kalshiPrices,
  kraken: async () =>
    (await import('@pairlens/fast-exchange-connectors/kraken')).krakenPrices,
  kucoin: async () =>
    (await import('@pairlens/fast-exchange-connectors/kucoin')).kucoinPrices,
  mexc: async () =>
    (await import('@pairlens/fast-exchange-connectors/mexc')).mexcPrices,
  okx: async () =>
    (await import('@pairlens/fast-exchange-connectors/okx')).okxPrices,
  polymarket: async () =>
    (await import('@pairlens/fast-exchange-connectors/polymarket'))
      .polymarketPrices,
  upbit: async () =>
    (await import('@pairlens/fast-exchange-connectors/upbit')).upbitPrices,
}
