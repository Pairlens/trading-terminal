// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The market the example desks are drawn from: real candles of December 2026,
// four hours each for the coins, saved once. A visitor's browser asks no
// exchange for anything, so every place that shows these numbers has to say
// which day they are from.
import data from '@/data/market-december-2026.json'

/** The day every number in here was read. Always shown next to them. */
export const SNAPSHOT_DATE = '22 December 2026'

export type Asset = 'BTC' | 'ETH' | 'SOL' | 'AAPL' | 'TSLA'

export const ASSETS: Record<
  Asset,
  { name: string; pair: string; decimals: number; logo: string }
> = {
  BTC: {
    name: 'Bitcoin',
    pair: 'BTC-USD',
    decimals: 0,
    logo: '/logos/coin-btc.webp',
  },
  ETH: {
    name: 'Ether',
    pair: 'ETH-USD',
    decimals: 1,
    logo: '/logos/coin-eth.webp',
  },
  SOL: {
    name: 'Solana',
    pair: 'SOL-USD',
    decimals: 2,
    logo: '/logos/coin-sol.webp',
  },
  AAPL: {
    name: 'Apple',
    pair: 'AAPL',
    decimals: 2,
    logo: '/logos/stock-aapl.webp',
  },
  TSLA: {
    name: 'Tesla',
    pair: 'TSLA',
    decimals: 2,
    logo: '/logos/stock-tsla.webp',
  },
}

/** Polymarket: "Fed Decision in January?", in cents. */
export const FED_ODDS = [
  { name: 'Raise by 25 bps', cents: 84.5 },
  { name: 'No change', cents: 14.5 },
  { name: 'Raise by 50+ bps', cents: 0.9 },
  { name: 'Cut by 50+ bps', cents: 0.6 },
  { name: 'Cut by 25 bps', cents: 0.5 },
] as const

/** Funding per 8 hours, in percent, at 17:41 UTC. */
export const FUNDING = [
  {
    venue: 'Binance',
    logo: '/logos/binance.webp',
    rates: { BTC: 0.0024, ETH: 0.0021, SOL: 0.0081 },
  },
  {
    venue: 'Bybit',
    logo: '/logos/bybit.webp',
    rates: { BTC: 0.0031, ETH: 0.0005, SOL: -0.0034 },
  },
  {
    venue: 'OKX',
    logo: '/logos/okx.webp',
    rates: { BTC: 0.0064, ETH: 0.001, SOL: 0.0011 },
  },
  {
    venue: 'KuCoin',
    logo: '/logos/kucoin.webp',
    rates: { BTC: 0.01, ETH: 0.01, SOL: 0.01 },
  },
  {
    venue: 'Kraken',
    logo: '/logos/kraken.webp',
    rates: { BTC: 0.0131, ETH: 0.0052, SOL: -0.007 },
  },
] as const

export interface Candle {
  open: number
  high: number
  low: number
  close: number
  volume: number
}

/** A price level with its size. */
export type Level = readonly [price: number, size: number]

interface Saved {
  open: number
  candles: Array<number>
  asks?: Array<Array<number>>
  bids?: Array<Array<number>>
}
const SAVED: Record<Asset, Saved> = data

/** Asks from the highest down, then bids, the way an order book is read. */
export function orderBook(asset: Asset): {
  asks: Array<Level>
  bids: Array<Level>
} {
  const { asks = [], bids = [] } = SAVED[asset]
  const level = ([price, size]: Array<number>): Level => [price, size]
  return {
    asks: asks.map(level).sort((a, b) => b[0] - a[0]),
    bids: bids.map(level),
  }
}

/** "45,217" or "57.42": as many decimals as the market itself shows. */
export function money(asset: Asset, price: number): string {
  const digits = ASSETS[asset].decimals
  return price.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
}

/** "+3.4%", with a real minus sign when it fell. */
export function signed(percent: number, digits = 1): string {
  const sign = percent >= 0 ? '+' : '\u2212'
  return `${sign}${Math.abs(percent).toFixed(digits)}%`
}

export interface Study {
  all: Array<Candle>
  /** The candles a chart shows, and how many came before them. */
  shown: Array<Candle>
  skipped: number
  close: number
  /** The highest and lowest price of the last ten days. */
  resistance: number
  support: number
  stop: number
  target: number
  /** SuperTrend of each candle on the chart: which side it is on and where. */
  trend: Array<{ up: boolean; price: number }>
  /** Since the month opened, in percent. */
  move: number
}

const studies = new Map<Asset, Study>()

export function study(asset: Asset): Study {
  const known = studies.get(asset)
  if (known) return known
  const { open, candles } = SAVED[asset]
  const all: Array<Candle> = []
  for (let i = 0; i < candles.length; i += 5) {
    all.push({
      open: candles[i],
      high: candles[i + 1],
      low: candles[i + 2],
      close: candles[i + 3],
      volume: candles[i + 4],
    })
  }
  const skipped = all.length - Math.min(112, all.length - 6)
  const shown = all.slice(skipped)
  const late = shown.slice(-60)
  const close = all[all.length - 1].close
  const resistance = Math.max(...late.map((c) => c.high))
  const result: Study = {
    all,
    shown,
    skipped,
    close,
    resistance,
    support: Math.min(...late.map((c) => c.low)),
    stop: Math.min(...shown.slice(-14).map((c) => c.low)) * 0.998,
    target: Math.max(resistance * 0.997, close * 1.02),
    trend: superTrend(all).slice(skipped),
    move: (close / open - 1) * 100,
  }
  studies.set(asset, result)
  return result
}

/** SuperTrend over 10 candles and 3 average ranges, as `pairlens.ta` has it. */
function superTrend(candles: Array<Candle>): Study['trend'] {
  let range = 0
  let upper = 0
  let lower = 0
  let up = true
  return candles.map((candle, i) => {
    const before = i ? candles[i - 1].close : candle.open
    const reach = Math.max(
      candle.high - candle.low,
      Math.abs(candle.high - before),
      Math.abs(candle.low - before),
    )
    range = i < 10 ? (range * i + reach) / (i + 1) : (range * 9 + reach) / 10
    const middle = (candle.high + candle.low) / 2
    let top = middle + 3 * range
    let bottom = middle - 3 * range
    if (i) {
      if (top >= upper && before <= upper) top = upper
      if (bottom <= lower && before >= lower) bottom = lower
      up = up ? candle.close >= bottom : candle.close > top
    }
    upper = top
    lower = bottom
    return { up, price: up ? bottom : top }
  })
}

/** Wilder's RSI over 14 candles. Nothing for the first 14. */
export function rsi(candles: Array<Candle>): Array<number | null> {
  let gain = 0
  let loss = 0
  return candles.map((candle, i) => {
    if (i === 0) return null
    const change = candle.close - candles[i - 1].close
    const up = Math.max(change, 0)
    const down = Math.max(-change, 0)
    if (i <= 14) {
      gain += up / 14
      loss += down / 14
    } else {
      gain = (gain * 13 + up) / 14
      loss = (loss * 13 + down) / 14
    }
    return i < 14 ? null : 100 - 100 / (1 + gain / loss)
  })
}

/** What one risks against what one could make: "1.9". */
export function reward(asset: Asset): string {
  const { close, stop, target } = study(asset)
  return ((target - close) / (close - stop)).toFixed(1)
}

export interface Exit {
  kind: 'take' | 'stop'
  name: string
  move: string
  price: number
  sells: string
}

/** Three take profits, 4% apart, and one stop under all of them. */
export function exits(asset: Asset): Array<Exit> {
  const { close } = study(asset)
  const parts = ['34%', '33%', '33%']
  const takes = parts.map((part, i): Exit => {
    const gain = (i + 1) * 4
    return {
      kind: 'take',
      name: 'Take profit',
      move: signed(gain, 0),
      price: close * (1 + gain / 100),
      sells: `Sell ${part}`,
    }
  })
  return [
    ...takes,
    {
      kind: 'stop',
      name: 'Stop loss',
      move: signed(-6, 0),
      price: close * 0.94,
      sells: 'Sell what is left',
    },
  ]
}

/** One bar for each candle, as wide as its body: the barcode on the receipt,
 * drawn 1000 by 80. */
export function barcode(asset: Asset): string {
  const candles = study(asset).shown
  const step = 1000 / candles.length
  const body = (c: Candle) => Math.abs(c.close - c.open)
  const widest = Math.max(...candles.map(body))
  return candles
    .map((candle, i) => {
      const x = (i * step).toFixed(1)
      const width = step * (0.18 + 0.72 * Math.sqrt(body(candle) / widest))
      return `M${x} 0h${width.toFixed(1)}v80H${x}z`
    })
    .join('')
}
