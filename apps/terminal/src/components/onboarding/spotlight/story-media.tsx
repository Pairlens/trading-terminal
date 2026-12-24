// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the pages of the tour are drawn with: the seven classes and an example
 * of each, the exchanges, the orders on their way to one, and the bar you
 * drag. The prices are those of the night of 23 December 2026.
 */
import {
  Bitcoin,
  Dog,
  Flame,
  Gem,
  Layers,
  TrendingUp,
  Vote,
} from 'lucide-react'

import { cn } from '@pairlens/ui/lib/utils'

import btc from './pictures/c-btc.webp'
import doge from './pictures/c-doge.webp'
import eth from './pictures/c-eth.webp'
import link from './pictures/c-link.webp'
import sol from './pictures/c-sol.webp'
import xrp from './pictures/c-xrp.webp'
import fed from './pictures/e-fed.webp'
import punks from './pictures/n-punks.webp'
import apple from './pictures/s-aapl.webp'
import type { LucideIcon } from 'lucide-react'
import type { CSSProperties, KeyboardEvent, PointerEvent } from 'react'
import type { DrawnMark } from '@/lib/workspace-store/desk-drawing'

/** A number the way the reader's language writes it. */
export const inWords = (value: number, locale: string, decimals = 2): string =>
  value.toLocaleString(locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })

export type AssetExample = {
  /** Also `discovery.sections.<id>` and `onboarding.oneTerminal.examples.<id>`. */
  id: 'spot' | 'stocks' | 'perp' | 'dex' | 'prediction' | 'memecoin' | 'nft'
  Icon: LucideIcon
  fill: string
  picture: string
  round: boolean
  price: (locale: string) => string
}

export const ASSETS: ReadonlyArray<AssetExample> = [
  {
    id: 'spot',
    Icon: Bitcoin,
    fill: 'bg-asset-spot',
    picture: btc,
    round: true,
    price: (locale) => inWords(47399.9, locale),
  },
  {
    id: 'stocks',
    Icon: TrendingUp,
    fill: 'bg-asset-stocks',
    picture: apple,
    round: false,
    price: (locale) => inWords(341.54, locale),
  },
  {
    id: 'perp',
    Icon: Layers,
    fill: 'bg-asset-perp',
    picture: eth,
    round: true,
    price: (locale) => inWords(1523.96, locale),
  },
  {
    id: 'dex',
    Icon: Flame,
    fill: 'bg-asset-dex',
    picture: sol,
    round: true,
    price: (locale) => inWords(59.18, locale),
  },
  {
    id: 'prediction',
    Icon: Vote,
    fill: 'bg-asset-prediction',
    picture: fed,
    round: false,
    price: (locale) =>
      (0.845).toLocaleString(locale, {
        style: 'percent',
        minimumFractionDigits: 1,
      }),
  },
  {
    id: 'memecoin',
    Icon: Dog,
    fill: 'bg-asset-memecoin',
    picture: doge,
    round: true,
    price: (locale) =>
      (7.74e9).toLocaleString(locale, {
        notation: 'compact',
        style: 'currency',
        currency: 'USD',
        currencyDisplay: 'narrowSymbol',
        maximumFractionDigits: 2,
      }),
  },
  {
    id: 'nft',
    Icon: Gem,
    fill: 'bg-cream',
    picture: punks,
    round: false,
    price: (locale) => `${inWords(27.99, locale)} ETH`,
  },
]

/** The exchanges on the page about orders, by the plugin that draws them. */
export const VENUES = [
  { id: 'okx-market-connector', name: 'OKX' },
  { id: 'binance-market-connector', name: 'Binance' },
  { id: 'coinbase-market-connector', name: 'Coinbase' },
  { id: 'jupiter-dex-connector', name: 'Jupiter' },
  { id: 'bybit-market-connector', name: 'ByBit' },
  { id: 'kraken-market-connector', name: 'Kraken' },
] as const

export type OrderSlip = {
  side: 'buy' | 'sell'
  coin: string
  picture: string
  amount: number
  decimals: number
  value: number
  /** Without one it is a market order. */
  limit?: number
}

export const ORDERS: ReadonlyArray<OrderSlip> = [
  {
    side: 'buy',
    coin: 'BTC',
    picture: btc,
    amount: 0.0527,
    decimals: 4,
    value: 2500,
  },
  {
    side: 'buy',
    coin: 'ETH',
    picture: eth,
    amount: 0.7874,
    decimals: 4,
    value: 1200,
  },
  {
    side: 'sell',
    coin: 'XRP',
    picture: xrp,
    amount: 650,
    decimals: 0,
    value: 500.76,
    limit: 0.7704,
  },
  {
    side: 'buy',
    coin: 'SOL',
    picture: sol,
    amount: 13.5177,
    decimals: 4,
    value: 800,
  },
  {
    side: 'sell',
    coin: 'LINK',
    picture: link,
    amount: 40,
    decimals: 0,
    value: 376.48,
    limit: 9.412,
  },
  {
    side: 'buy',
    coin: 'DOGE',
    picture: doge,
    amount: 4997,
    decimals: 0,
    value: 250,
  },
]

const MARK_FILL = {
  ink: 'currentColor',
  up: 'var(--field-green)',
  down: 'var(--tour-loss)',
} as const

/** The inside of a panel, seen from across the room. */
export function PanelMarks({
  marks,
  calm = false,
}: {
  marks: ReadonlyArray<DrawnMark>
  /** Everything in one colour: a panel in the hand. */
  calm?: boolean
}) {
  return marks.map((mark, i) => (
    <path
      key={i}
      d={mark.d}
      fill={calm ? 'currentColor' : MARK_FILL[mark.tone]}
      opacity={mark.opacity}
    />
  ))
}

const STEPS_BY_KEY: Partial<Record<string, number>> = {
  ArrowRight: 1,
  ArrowUp: 1,
  ArrowLeft: -1,
  ArrowDown: -1,
  PageUp: 5,
  PageDown: -5,
}

/** A thick bar you pull, or walk along with the arrow keys. */
export function PullBar({
  label,
  text,
  value,
  min,
  max,
  step,
  share,
  valueAt,
  onChange,
  mark,
  children,
  className,
}: {
  label: string
  /** The value, said in words. */
  text: string
  value: number
  min: number
  max: number
  step: number
  /** How full the bar is at a value, 0 to 1, and the other way round. */
  share: (value: number) => number
  valueAt: (share: number) => number
  onChange: (value: number) => void
  /** Something to measure against, as a share of the bar. */
  mark?: number
  children?: React.ReactNode
  className?: string
}) {
  const set = (next: number) => {
    const at = Math.min(max, Math.max(min, Math.round(next / step) * step))
    if (at !== value) onChange(at)
  }
  const pull = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    set(valueAt((event.clientX - box.left) / box.width))
  }
  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={text}
      className={cn('tour-pull', className)}
      onPointerDown={(event) => {
        if (event.button !== 0) return
        event.currentTarget.setPointerCapture(event.pointerId)
        pull(event)
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) pull(event)
      }}
      onKeyDown={(event: KeyboardEvent) => {
        const steps = STEPS_BY_KEY[event.key]
        if (steps === undefined) return
        event.preventDefault()
        event.stopPropagation()
        set(value + steps * step)
      }}
    >
      {children}
      <i style={{ '--full': share(value) } as CSSProperties}>
        <span />
      </i>
      {mark !== undefined && <u style={{ '--at': mark } as CSSProperties} />}
    </div>
  )
}
