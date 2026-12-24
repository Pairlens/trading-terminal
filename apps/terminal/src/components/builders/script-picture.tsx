// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a ready-made script does, drawn.
 *
 * Every picture is worked out from the same real candles with the script's own
 * defaults, so none of them promises a shape the script cannot make. Only for
 * scripts that ship with the app: what somebody wrote themselves is never
 * drawn from imagination.
 */
import { memo, useMemo } from 'react'

import { cn } from '@pairlens/ui'
import {
  PICTURE_CLOSES,
  PICTURE_HIGHS,
  PICTURE_LOWS,
} from '@/lib/indicators/picture-candles'
import {
  bands,
  ema,
  highestBefore,
  rsi,
  sma,
  supertrend,
} from '@/lib/indicators/script-math'

export type ScriptPictureKind =
  | 'sma'
  | 'rsi'
  | 'macd'
  | 'bollinger'
  | 'supertrend'
  | 'htf'
  | 'ema-cross'
  | 'breakout'
  | 'level'
  | 'move'

/** How many of the candles are on show. The rest only warm the maths up. */
const SHOWN = 96
/** An alert is about the last days, so it shows fewer, wider. */
const SHOWN_ALERT = 70

type Shape = {
  d: string
  fill?: string
  stroke?: string
  width?: number
}

type Point = readonly [x: number, y: number]

const at = (n: number) => String(Math.round(n * 10) / 10)

function path(points: Array<Point>): string {
  return `M${points.map(([x, y]) => `${at(x)} ${at(y)}`).join('L')}`
}

const box = (x: number, y: number, w: number, h: number) =>
  `M${at(x)} ${at(y)}h${at(w)}v${at(h)}h${at(-w)}z`

const line = (d: string, stroke: string, width: number): Shape => ({
  d,
  stroke,
  width,
})

/** Runs of neighbours that answer the same, as `[from, to, answer]`. */
function runs(count: number, answer: (i: number) => boolean) {
  const out: Array<[from: number, to: number, value: boolean]> = []
  for (let i = 0; i < count;) {
    const value = answer(i)
    let j = i
    while (j + 1 < count && answer(j + 1) === value) j += 1
    out.push([i, j, value])
    i = j + 1
  }
  return out
}

function draw(kind: ScriptPictureKind, w: number, h: number): Array<Shape> {
  const alert = kind === 'level' || kind === 'move'
  const n = alert ? SHOWN_ALERT : SHOWN
  const inset = alert ? 0 : 4
  const closes = PICTURE_CLOSES
  const cut = (values: Array<number | null>) =>
    values.slice(-n).map((v) => v ?? 0)
  const x = (i: number) => inset + (i * (w - inset * 2)) / (n - 1)
  const scale = (values: Array<number>, pad: number) => {
    const low = Math.min(...values)
    const high = Math.max(...values)
    return (v: number) => pad + ((high - v) / (high - low || 1)) * (h - pad * 2)
  }
  const through = (
    values: Array<number>,
    y: (v: number) => number,
    from = 0,
    to = values.length - 1,
  ): Array<Point> => {
    const points: Array<Point> = []
    for (let i = from; i <= to; i += 1) points.push([x(i), y(values[i])])
    return points
  }

  const hue = 'var(--script-hue)'
  const price = cut(closes)
  const quietLine = 'color-mix(in oklab, var(--quiet) 55%, var(--card))'

  switch (kind) {
    case 'sma': {
      const y = scale(price, 14)
      return [
        line(path(through(price, y)), quietLine, 2),
        line(path(through(cut(sma(closes, 20)), y)), hue, 6),
      ]
    }
    case 'rsi': {
      const y = (v: number) => 8 + ((100 - v) / 100) * (h - 16)
      return [
        { d: box(0, 0, w, y(70)), fill: 'var(--down-wash)' },
        { d: box(0, y(30), w, h - y(30)), fill: 'var(--up-wash)' },
        line(path(through(cut(rsi(closes, 14)), y)), hue, 5),
      ]
    }
    case 'macd': {
      const fast = ema(closes, 12)
      const slow = ema(closes, 26)
      const macd = fast.map((v, i) => v - slow[i])
      const signal = ema(macd, 9)
      const gap = cut(macd.map((v, i) => v - signal[i]))
      const most = Math.max(...gap.map(Math.abs))
      const bar = (w - inset * 2) / n
      const bars = gap.map((v, i): Shape => {
        const size = Math.max(1.5, (Math.abs(v) / most) * (h / 2 - 8))
        return {
          d: box(x(i) - bar / 2, v > 0 ? h / 2 - size : h / 2, bar + 0.3, size),
          fill: v > 0 ? 'var(--up-fill)' : 'var(--down-fill)',
        }
      })
      const own = cut(macd)
      const y = scale([...own, ...cut(signal)], 14)
      return [...bars, line(path(through(own, y)), hue, 4)]
    }
    case 'bollinger': {
      const { upper, lower } = bands(closes, 20, 2)
      const top = cut(upper)
      const bottom = cut(lower)
      const y = scale([...top, ...bottom], 6)
      return [
        {
          d: `${path([...through(top, y), ...through(bottom, y).reverse()])}z`,
          fill: hue,
        },
        line(path(through(price, y)), 'var(--ink)', 2.5),
      ]
    }
    case 'supertrend': {
      const trend = supertrend(PICTURE_HIGHS, PICTURE_LOWS, closes, 10, 3)
      const own = cut(trend.line)
      const up = trend.up.slice(-n)
      const y = scale([...own, ...price], 12)
      return [
        line(path(through(price, y)), quietLine, 2),
        ...runs(n, (i) => up[i]).map(([from, to, rising]) =>
          line(
            path(through(own, y, from, to)),
            rising ? 'var(--up-fill)' : 'var(--down-fill)',
            6,
          ),
        ),
      ]
    }
    case 'htf': {
      const daily = ema(closes, 24)
      const held = cut(closes.map((_, i) => daily[i - (i % 24)]))
      const y = scale(price, 14)
      const days: Array<[from: number, to: number]> = []
      held.forEach((v, i) => {
        if (i === 0 || held[i - 1] !== v) days.push([i, i])
        else days[days.length - 1][1] = i
      })
      const steps = days
        .map(([from], i) =>
          i === 0
            ? `M${at(x(0))} ${at(y(held[0]))}`
            : `H${at(x(from))}V${at(y(held[from]))}`,
        )
        .join('')
      return [
        ...days.map(([from, to]): Shape => {
          const right = to === n - 1 ? w : x(to + 1)
          const left = from === 0 ? 0 : x(from)
          return {
            d: box(left, 0, right - left, h),
            fill:
              price[to] >= held[from] ? 'var(--up-wash)' : 'var(--down-wash)',
          }
        }),
        line(path(through(price, y)), quietLine, 2),
        line(`${steps}H${at(x(n - 1))}`, hue, 5),
      ]
    }
    case 'ema-cross': {
      const fast = cut(ema(closes, 9))
      const slow = cut(ema(closes, 24))
      const y = scale([...fast, ...slow], 14)
      return [
        ...runs(n, (i) => fast[i] > slow[i]).map(([from, to, long]): Shape => {
          const end = Math.min(to + 1, n - 1)
          return {
            d: `${path([
              ...through(fast, y, from, end),
              ...through(slow, y, from, end).reverse(),
            ])}z`,
            fill: long ? 'var(--up-fill)' : 'var(--down-fill)',
          }
        }),
        line(path(through(slow, y)), 'var(--foreground)', 3),
        line(path(through(fast, y)), hue, 5),
      ]
    }
    case 'breakout': {
      const ceiling = cut(highestBefore(closes, 20))
      const y = scale(price, 14)
      const out = runs(n, (i) => price[i] > ceiling[i]).filter(([, , o]) => o)
      return [
        {
          d: `${path(through(ceiling, y))}V${h}H${at(x(0))}z`,
          fill: 'var(--raised)',
        },
        line(path(through(price, y)), 'var(--quiet)', 2.5),
        ...out.map(([from, to]) =>
          line(path(through(price, y, Math.max(0, from - 1), to)), hue, 6),
        ),
      ]
    }
    case 'level': {
      const y = scale(price, 8)
      const level = y(46_000)
      return [
        {
          d: box(0, 0, w, level),
          fill: 'color-mix(in oklab, var(--script-hue) 20%, transparent)',
        },
        line(path(through(price, y)), 'var(--quiet)', 3),
        { d: box(0, level - 3, w, 6), fill: hue },
      ]
    }
    case 'move': {
      const y = scale(price, 8)
      let low = 40
      for (let i = 40; i < n; i += 1) if (price[i] < price[low]) low = i
      let high = low
      for (let i = low; i < n; i += 1) if (price[i] > price[high]) high = i
      return [
        {
          d: box(
            x(low),
            y(price[high]),
            x(high) - x(low),
            y(price[low]) - y(price[high]),
          ),
          fill: hue,
        },
        line(path(through(price, y)), 'var(--quiet)', 3),
      ]
    }
  }
}

export const ScriptPicture = memo(function ScriptPicture({
  kind,
  hue,
  width = 440,
  height = 150,
  className,
}: {
  kind: ScriptPictureKind
  /** The colour of its own line: the page it is on. */
  hue: string
  /** The box it is worked out for. It keeps that ratio at any size. */
  width?: number
  height?: number
  className?: string
}) {
  const shapes = useMemo(() => draw(kind, width, height), [kind, width, height])
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${width} ${height}`}
      className={cn('block h-auto w-full', className)}
      style={{ '--script-hue': hue } as React.CSSProperties}
    >
      {shapes.map((shape, i) => (
        <path
          key={i}
          d={shape.d}
          fill={shape.fill ?? 'none'}
          stroke={shape.stroke}
          strokeWidth={shape.width}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      ))}
    </svg>
  )
})
