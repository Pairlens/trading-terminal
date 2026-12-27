// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A small chart of the candles that ship with the app, for a card that shows
 * what a ready-made alert or script does.
 *
 * It is drawn for the size it has, never stretched to it: a wider card shows
 * more candles, and a candle, a line and a letter keep their size on every
 * screen. Everything lands on whole pixels, which is what makes a candle sharp
 * on a monitor that has only one pixel per point.
 */
import { memo, useCallback, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'

import type { ReactNode } from 'react'
import type { ChartBar } from '@pairlens/fast-financial-charts/types'
import type { PictureCandles } from '@/lib/indicators/picture-candles'
import type { Line } from '@/lib/indicators/script-math'
import { niceTicks, tickText } from '@/components/bots/trade-picture'
import { shortDay } from '@/lib/format-time'

/** The part of the picture the candles are on, in pixels. */
export type Plot = {
  bars: ReadonlyArray<ChartBar>
  /** The first candle on show, and one past the last. */
  from: number
  to: number
  width: number
  /** Of the candles, and of the strip under them (0 without one). */
  height: number
  strip: number
  /** From one candle to the next. */
  pitch: number
  /** The middle of a candle. */
  x: (index: number) => number
  y: (price: number) => number
  /** No room for a scale, and so for no words either. */
  bare: boolean
}

export type Layers = {
  /** Behind the candles. */
  under?: ReactNode
  /** On top of them. */
  over?: ReactNode
  /** Words, bells and tags: HTML at the plot's own coordinates. */
  marks?: ReactNode
}

/** The room the prices and the days take, in pixels. */
const SCALE = 56
const DAYS = 20
/** Under this, the candles get all of it. */
const BARE = { width: 300, height: 112 }
/** Free candles between the last one and the scale. */
const AHEAD = 2.5

const HOUR = 3_600_000
/** How far apart the days or the hours under a chart may be. */
const CLOCK = [1, 2, 3, 6, 12, 24, 48, 96].map((hours) => hours * HOUR)

/** Thicker where there is room, so a wide card is not a wall of hairlines. */
function pitchOf(width: number, least: number): number {
  const wanted = Math.round(5.6 + width / 270)
  const fits = Math.floor(width / (least + AHEAD))
  return Math.max(3, Math.min(14, wanted, Math.max(3, fits)))
}

function plotOf(
  { bars }: PictureCandles,
  size: { width: number; height: number },
  look: {
    until: number
    least: number
    fit: ReadonlyArray<Line>
    strip: number
    lid: number
  },
): Plot {
  const bare = size.width < BARE.width || size.height < BARE.height
  const width = size.width - (bare ? 0 : SCALE)
  const tall = size.height - (bare ? 0 : DAYS)
  const strip = Math.round(tall * look.strip)
  const height = tall - strip
  const pitch = pitchOf(width, look.least)
  const to = Math.min(look.until, bars.length)
  // One more than fits, so the oldest is cut by the edge and not by a gap.
  const from = Math.max(0, to - Math.ceil(width / pitch - AHEAD) - 1)
  let low = Infinity
  let high = -Infinity
  for (let i = from; i < to; i += 1) {
    low = Math.min(low, bars[i].low)
    high = Math.max(high, bars[i].high)
    for (const line of look.fit) {
      low = Math.min(low, line[i] ?? low)
      high = Math.max(high, line[i] ?? high)
    }
  }
  const top = bare ? 8 : look.lid
  const bottom = bare ? 8 : 12
  const scale = (height - top - bottom) / (high - low || 1)
  const last = width - Math.round(AHEAD * pitch) + 0.5
  return {
    bars,
    from,
    to,
    width,
    height,
    strip,
    pitch,
    bare,
    x: (index) => last - (to - 1 - index) * pitch,
    y: (price) => top + (high - price) * scale,
  }
}

/** A line through one value per candle, broken where there is none. */
export function pathOf(
  plot: Pick<Plot, 'from' | 'to' | 'x'>,
  line: Line,
  y: (value: number) => number,
  from = plot.from,
  to = plot.to - 1,
): string {
  let d = ''
  for (let i = Math.max(0, from); i <= to; i += 1) {
    const value = line[i]
    if (value === null) continue
    const joined = d !== '' && line[i - 1] !== null
    d += `${joined ? 'L' : 'M'}${plot.x(i).toFixed(1)} ${y(value).toFixed(1)}`
  }
  return d
}

export function Stroke({
  d,
  color,
  width = 1.75,
  dash,
}: {
  d: string
  color: string
  width?: number
  dash?: string
}) {
  return (
    <path
      d={d}
      fill="none"
      stroke={color}
      strokeWidth={width}
      strokeDasharray={dash}
      strokeLinejoin="round"
      strokeLinecap="round"
    />
  )
}

/** Always odd, so the wick has a middle to stand on. */
export const bodyOf = (pitch: number) => 2 * Math.floor(pitch * 0.34) + 1

const Candles = memo(function Candles({ plot }: { plot: Plot }) {
  const { bars, from, to, pitch, x, y } = plot
  const body = bodyOf(pitch)
  const d = { up: '', down: '' }
  for (let i = from; i < to; i += 1) {
    const { open, high, low, close } = bars[i]
    const side = close >= open ? 'up' : 'down'
    const wick = Math.floor(x(i))
    const left = wick - (body - 1) / 2
    const top = Math.round(y(Math.max(open, close)))
    const tall = Math.max(1, Math.round(y(Math.min(open, close))) - top)
    const tip = Math.round(y(high))
    const toe = Math.max(tip + 1, Math.round(y(low)))
    d[side] +=
      `M${wick} ${tip}h1V${toe}h-1zM${left} ${top}h${body}v${tall}h-${body}z`
  }
  return (
    <g shapeRendering="crispEdges">
      <path d={d.up} fill="var(--up-fill)" />
      <path d={d.down} fill="var(--down-fill)" />
    </g>
  )
})

/** Where the price is ruled, and where the days are. */
function rulesOf(plot: Plot, language: string) {
  if (plot.bare) return { prices: [], times: [], step: 0 }
  const { bars, from, to, height, pitch, width, x, y } = plot
  const perPixel = (y(0) - y(1)) ** -1
  const high = y(0) * perPixel
  const low = high - height * perPixel
  const ticks = niceTicks(low, high, Math.max(2, height / 46))
  const prices = ticks
    .map((price) => ({ price, y: Math.round(y(price)) }))
    .filter((tick) => tick.y > 14 && tick.y < height - 5)
  const candle = bars[1].ts - bars[0].ts
  const every = CLOCK.find((step) => (step / candle) * pitch >= 84) ?? CLOCK[7]
  const times: Array<{ x: number; text: string }> = []
  for (let i = from; i < to; i += 1) {
    const { ts } = bars[i]
    if (ts % every !== 0) continue
    const at = Math.floor(x(i))
    if (at < 22 || at > width - 18) continue
    const hour = new Date(ts).getUTCHours()
    times.push({
      x: at,
      text: hour
        ? `${String(hour).padStart(2, '0')}:00`
        : shortDay(ts, language),
    })
  }
  return { prices, times, step: ticks.length > 1 ? ticks[1] - ticks[0] : 0 }
}

const RULE = 'color-mix(in oklab, var(--foreground) 7%, transparent)'

export function MarketPicture({
  candles,
  until = candles.bars.length,
  least = 0,
  fit = [],
  strip = 0,
  lid = 30,
  hue,
  taken,
  draw,
  className,
}: {
  candles: PictureCandles
  /** One past the last candle on show. */
  until?: number
  /** Candles it takes to say what it says. They get thinner to fit. */
  least?: number
  /** Lines the price scale has to leave room for. */
  fit?: ReadonlyArray<Line>
  /** How much of the height is a strip of its own, under the candles. */
  strip?: number
  /** Free room over the highest price. */
  lid?: number
  /** The colour of what is drawn on the candles: the page it is on. */
  hue: string
  /** A price that has a tag of its own on the scale. */
  taken?: number
  draw: (plot: Plot) => Layers
  className?: string
}) {
  const { i18n } = useTranslation()
  const [size, setSize] = useState({ width: 0, height: 0 })
  const observer = useRef<ResizeObserver | null>(null)
  // Measured before the first paint, so a card never flashes an empty top.
  const box = useCallback((element: HTMLElement | null) => {
    observer.current?.disconnect()
    observer.current = null
    if (!element) return
    const measure = () => {
      const { clientWidth: width, clientHeight: height } = element
      setSize((was) =>
        was.width === width && was.height === height ? was : { width, height },
      )
    }
    measure()
    observer.current = new ResizeObserver(measure)
    observer.current.observe(element)
  }, [])

  const plot = useMemo(
    () =>
      size.width > 0
        ? plotOf(candles, size, { until, least, fit, strip, lid })
        : null,
    [candles, size, until, least, fit, strip, lid],
  )
  const layers = plot ? draw(plot) : null
  const rules = plot ? rulesOf(plot, i18n.language) : null
  const floor = plot ? plot.height + plot.strip : 0

  return (
    <span
      ref={box}
      aria-hidden
      dir="ltr"
      className={cn(
        'market-picture relative block w-full shrink-0 overflow-hidden select-none',
        className,
      )}
      style={{ '--picture-hue': hue } as React.CSSProperties}
    >
      {plot && layers && rules ? (
        <>
          <svg
            width={size.width}
            height={size.height}
            className="absolute inset-0"
          >
            <g shapeRendering="crispEdges" fill={RULE}>
              {rules.prices.map((tick) => (
                <rect
                  key={tick.price}
                  y={tick.y}
                  width={plot.width}
                  height={1}
                />
              ))}
              {rules.times.map((time) => (
                <rect key={time.x} x={time.x} width={1} height={floor} />
              ))}
            </g>
            <svg width={plot.width} height={floor} className="overflow-hidden">
              {layers.under}
              <Candles plot={plot} />
              {layers.over}
            </svg>
          </svg>
          {rules.prices
            .filter(
              (tick) =>
                taken === undefined || Math.abs(tick.y - plot.y(taken)) > 17,
            )
            .map((tick) => (
              <span
                key={tick.price}
                className="absolute -translate-y-1/2 font-mono text-[11px] leading-none text-muted-foreground"
                style={{ top: tick.y, left: plot.width + 8 }}
              >
                {tickText(tick.price, rules.step)}
              </span>
            ))}
          {rules.times.map((time) => (
            <span
              key={time.x}
              className="absolute -translate-x-1/2 text-[11px] leading-none whitespace-nowrap text-muted-foreground"
              style={{ left: time.x, top: floor + 6 }}
            >
              {time.text}
            </span>
          ))}
          {plot.bare ? null : (
            <span className="absolute top-[11px] left-[17px] flex gap-1.5 text-[11.5px] leading-none font-semibold text-muted-foreground">
              {candles.pair}
              <span className="font-mono font-normal">{candles.timeframe}</span>
            </span>
          )}
          {layers.marks}
        </>
      ) : null}
    </span>
  )
}
