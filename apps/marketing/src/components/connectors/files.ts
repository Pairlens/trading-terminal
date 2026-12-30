// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The file of each exchange, loaded when somebody presses it and not before.
import type { ExchangeFile } from '@pairlens/fast-exchange-connectors'

export const FILES: Record<string, () => Promise<ExchangeFile>> = {
  binance: async () =>
    (await import('@pairlens/fast-exchange-connectors/binance')).binance,
  bitfinex: async () =>
    (await import('@pairlens/fast-exchange-connectors/bitfinex')).bitfinex,
  bitget: async () =>
    (await import('@pairlens/fast-exchange-connectors/bitget')).bitget,
  bitvavo: async () =>
    (await import('@pairlens/fast-exchange-connectors/bitvavo')).bitvavo,
  bybit: async () =>
    (await import('@pairlens/fast-exchange-connectors/bybit')).bybit,
  coinbase: async () =>
    (await import('@pairlens/fast-exchange-connectors/coinbase')).coinbase,
  cryptocom: async () =>
    (await import('@pairlens/fast-exchange-connectors/cryptocom')).cryptocom,
  gate: async () =>
    (await import('@pairlens/fast-exchange-connectors/gate')).gate,
  htx: async () => (await import('@pairlens/fast-exchange-connectors/htx')).htx,
  hyperliquid: async () =>
    (await import('@pairlens/fast-exchange-connectors/hyperliquid'))
      .hyperliquid,
  kalshi: async () =>
    (await import('@pairlens/fast-exchange-connectors/kalshi')).kalshi,
  kraken: async () =>
    (await import('@pairlens/fast-exchange-connectors/kraken')).kraken,
  kucoin: async () =>
    (await import('@pairlens/fast-exchange-connectors/kucoin')).kucoin,
  mexc: async () =>
    (await import('@pairlens/fast-exchange-connectors/mexc')).mexc,
  okx: async () => (await import('@pairlens/fast-exchange-connectors/okx')).okx,
  polymarket: async () =>
    (await import('@pairlens/fast-exchange-connectors/polymarket')).polymarket,
  upbit: async () =>
    (await import('@pairlens/fast-exchange-connectors/upbit')).upbit,
}
