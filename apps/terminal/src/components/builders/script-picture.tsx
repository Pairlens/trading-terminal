// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a ready-made script does, drawn.
 *
 * Every picture is worked out from real candles with the script's own
 * defaults, so none of them promises a shape the script cannot make. A bot
 * shows the trades it would have made there, the lost ones too. Only for
 * scripts that ship with the app: what somebody wrote themselves is never
 * drawn from imagination.
 */
import { memo } from 'react'

import { cn } from '@pairlens/ui'

import { MarketPicture, Stroke, bodyOf, pathOf } from './market-picture'
import type { ComponentProps } from 'react'
import type { Layers, Plot } from './market-picture'
import type { BacktestTrade } from '@/lib/indicators/backtest'
import { formatMove } from '@/lib/format-move'
import { HOURLY, QUARTERS } from '@/lib/indicators/picture-candles'
import { breakout, emaCross, rsiReversion } from '@/lib/indicators/ready-made'
import {
  bands,
  ema,
  minus,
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
  | 'rsi-reversion'
  | 'breakout'

type Picture = Omit<
  ComponentProps<typeof MarketPicture>,
  'hue' | 'className' | 'taken'
>

const HUE = 'var(--picture-hue)'
const SECOND = 'color-mix(in oklab, var(--foreground) 62%, var(--card))'
const GUIDE = 'color-mix(in oklab, var(--foreground) 22%, transparent)'

const once = <T,>(make: () => T) => {
  let made: T | undefined
  return () => (made ??= make())
}

/** Runs of neighbours that answer the same, as `[from, to, answer]`. */
function runs(from: number, to: number, answer: (i: number) => boolean) {
  const out: Array<[from: number, to: number, value: boolean]> = []
  for (let i = from; i < to;) {
    const value = answer(i)
    let j = i
    while (j + 1 < to && answer(j + 1) === value) j += 1
    out.push([i, j, value])
    i = j + 1
  }
  return out
}

// ── Trades ───────────────────────────────────────────────────────────

/** Room one result needs on the picture. */
const TAG = { width: 46, height: 20 }

type Block = {
  trade: BacktestTrade
  closed: boolean
  long: boolean
  won: boolean
  left: number
  right: number
  a: number
  b: number
}

/** Each result over or under its block, wherever it hides no candle. */
function placeTags(plot: Plot, blocks: Array<Block>) {
  const placed: Array<Block & { x: number; y: number }> = []
  const across = TAG.width / 2
  const up = TAG.height / 2
  /** How many candles a tag here would hide. */
  const hidden = (x: number, y: number) => {
    let count = 0
    for (let i = plot.from; i < plot.to; i += 1) {
      if (Math.abs(plot.x(i) - x) > across + 2) continue
      const { high, low } = plot.bars[i]
      if (plot.y(high) < y + up + 2 && plot.y(low) > y - up - 2) count += 1
    }
    return count
  }
  for (const block of blocks) {
    if (!block.closed) continue
    const { left, right, a, b, won } = block
    const start = Math.max(left, 0)
    const above = Math.min(a, b) - up - 5
    const below = Math.max(a, b) + up + 5
    const spots = [(start + right) / 2, right - across, start + across]
      .map((x) => Math.min(plot.width - across - 4, Math.max(across + 6, x)))
      .flatMap((x) =>
        (won ? [above, below] : [below, above]).map((y) => ({ x, y })),
      )
      .filter(
        ({ x, y }) =>
          y > up + 2 &&
          y < plot.height - up - 2 &&
          // The pair's name stands in that corner.
          !(y < 34 && x < 130) &&
          !placed.some(
            (one) =>
              Math.abs(one.x - x) < TAG.width + 3 &&
              Math.abs(one.y - y) < TAG.height + 2,
          ),
      )
      .map((spot) => ({ ...spot, hides: hidden(spot.x, spot.y) }))
    const best = spots.reduce<(typeof spots)[number] | null>(
      (least, spot) => (least && least.hides <= spot.hides ? least : spot),
      null,
    )
    if (best) placed.push({ ...block, x: best.x, y: best.y })
  }
  return placed
}

/**
 * A block per trade, from where it went in to where it came out, and what it
 * made after fees. The arrow is the order it opened with.
 */
function drawTrades(plot: Plot, trades: Array<BacktestTrade>): Layers {
  const shown = trades
    .filter((trade) => (trade.exitIndex ?? plot.to) > plot.from + 1)
    .filter((trade) => trade.entryIndex < plot.to)
    .map((trade): Block => {
      const closed = trade.exitIndex !== null && trade.exitIndex < plot.to
      const end = closed ? (trade.exitIndex ?? plot.to) : plot.to - 1
      const exit = closed ? (trade.exitPrice ?? 0) : plot.bars[end].close
      const long = trade.direction === 'long'
      const won = closed ? trade.pnl > 0 : long === exit > trade.entryPrice
      const half = plot.pitch / 2
      const left = plot.x(trade.entryIndex) - half
      const right = plot.x(end) + half
      const a = Math.round(plot.y(trade.entryPrice))
      const b = Math.round(plot.y(exit))
      return { trade, closed, long, won, left, right, a, b }
    })

  // The latest first: where two results do not fit, it is the one that stays.
  const tags = plot.bare ? [] : placeTags(plot, [...shown].reverse())

  return {
    under: shown.map(({ trade, won, left, right, a, b }) => (
      <g key={trade.entryIndex}>
        <rect
          x={left}
          y={Math.min(a, b)}
          width={right - left}
          height={Math.max(2, Math.abs(a - b))}
          rx={4}
          fill={won ? 'var(--up-wash)' : 'var(--down-wash)'}
        />
        <rect
          x={left}
          y={a}
          width={right - left}
          height={1}
          fill={GUIDE}
          shapeRendering="crispEdges"
        />
      </g>
    )),
    over: shown
      .filter(({ trade }) => trade.entryIndex > plot.from)
      .map(({ trade, long }) => {
        const bar = plot.bars[trade.entryIndex]
        const x = plot.x(trade.entryIndex)
        const w = Math.max(4.5, bodyOf(plot.pitch) * 0.75)
        const y = long ? plot.y(bar.low) + 5 : plot.y(bar.high) - 5
        const tall = long ? w * 1.5 : -w * 1.5
        return (
          <path
            key={trade.entryIndex}
            d={`M${x} ${y}L${x + w} ${y + tall}H${x - w}z`}
            fill={long ? 'var(--up-fill)' : 'var(--down-fill)'}
            stroke="var(--card)"
            strokeWidth={3}
            strokeLinejoin="round"
            paintOrder="stroke"
          />
        )
      }),
    marks: tags.map(({ trade, won, x, y }, i) => (
      <b
        key={trade.entryIndex}
        className={cn(
          'picture-mark absolute flex h-5 -translate-1/2 items-center rounded-[6px] px-[5px] font-mono text-[11px] leading-none font-semibold text-money-ink',
          won ? 'bg-up-fill' : 'bg-down-fill',
        )}
        style={
          {
            left: x,
            top: y,
            '--n': tags.length - 1 - i,
          } as React.CSSProperties
        }
      >
        {formatMove(trade.pnlPercent * 100, 1)}
      </b>
    )),
  }
}

/** Under the candles, on a scale of its own. */
function inStrip(plot: Plot, low: number, high: number) {
  const pad = plot.strip > 60 ? 6 : 3
  return (value: number) =>
    plot.height +
    pad +
    ((high - value) / (high - low || 1)) * (plot.strip - pad * 2)
}

const stripRule = (plot: Plot) => (
  <rect
    y={plot.height}
    width={plot.width}
    height={1}
    fill={GUIDE}
    shapeRendering="crispEdges"
  />
)

function drawRsi(plot: Plot, line: ReturnType<typeof rsi>) {
  const y = inStrip(plot, 12, 88)
  const [over, under] = [Math.round(y(70)), Math.round(y(30))]
  return (
    <>
      {stripRule(plot)}
      <rect
        y={over}
        width={plot.width}
        height={under - over}
        fill="var(--well)"
      />
      <Stroke d={pathOf(plot, line, y)} color={HUE} />
    </>
  )
}

// ── One per script ───────────────────────────────────────────────────

const closes = once(() => HOURLY.bars.map((bar) => bar.close))

/** The same days on all six: a slow fall, and the jump that ended it. */
const UNTIL = 338
const LEAST = 58

const PICTURES: Record<ScriptPictureKind, () => Picture> = {
  sma: () => {
    const line = sma(closes(), 20)
    return {
      candles: HOURLY,
      until: UNTIL,
      least: LEAST,
      draw: (plot) => ({
        over: (
          <Stroke d={pathOf(plot, line, plot.y)} color={HUE} width={2.25} />
        ),
      }),
    }
  },
  rsi: () => {
    const line = rsi(closes(), 14)
    return {
      candles: HOURLY,
      until: UNTIL,
      least: LEAST,
      strip: 0.48,
      lid: 26,
      draw: (plot) => ({ under: drawRsi(plot, line) }),
    }
  },
  macd: () => {
    const macd = minus(ema(closes(), 12), ema(closes(), 26))
    const signal = ema(macd, 9)
    const gap = minus(macd, signal)
    return {
      candles: HOURLY,
      until: UNTIL,
      least: LEAST,
      strip: 0.48,
      lid: 26,
      draw: (plot) => {
        const seen = [macd, signal, gap].flatMap((line) =>
          line.slice(plot.from, plot.to).map((v) => Math.abs(v ?? 0)),
        )
        const most = Math.max(...seen)
        const y = inStrip(plot, -most, most)
        const zero = Math.round(y(0))
        const body = bodyOf(plot.pitch)
        const bars = { up: '', down: '' }
        for (let i = plot.from; i < plot.to; i += 1) {
          const value = gap[i] ?? 0
          const end = Math.round(y(value))
          const left = Math.floor(plot.x(i)) - (body - 1) / 2
          bars[value > 0 ? 'up' : 'down'] +=
            `M${left} ${zero}h${body}V${end}h-${body}z`
        }
        return {
          under: (
            <>
              {stripRule(plot)}
              <g shapeRendering="crispEdges">
                <path d={bars.up} fill="var(--up-fill)" opacity={0.6} />
                <path d={bars.down} fill="var(--down-fill)" opacity={0.6} />
              </g>
              <Stroke d={pathOf(plot, signal, y)} color={SECOND} width={1.25} />
              <Stroke d={pathOf(plot, macd, y)} color={HUE} />
            </>
          ),
        }
      },
    }
  },
  bollinger: () => {
    const { upper, lower } = bands(closes(), 20, 2)
    const middle = sma(closes(), 20)
    return {
      candles: HOURLY,
      until: UNTIL,
      least: LEAST,
      fit: [upper, lower],
      draw: (plot) => {
        const top = pathOf(plot, upper, plot.y)
        const bottom: Array<string> = []
        for (let i = plot.to - 1; i >= plot.from; i -= 1)
          bottom.push(`L${plot.x(i)} ${plot.y(lower[i] ?? 0).toFixed(1)}`)
        return {
          under: (
            <path
              d={`${top}${bottom.join('')}z`}
              fill="color-mix(in oklab, var(--picture-hue) 16%, transparent)"
            />
          ),
          over: (
            <>
              <Stroke d={top} color={HUE} width={1.5} />
              <Stroke d={pathOf(plot, lower, plot.y)} color={HUE} width={1.5} />
              <Stroke
                d={pathOf(plot, middle, plot.y)}
                color={HUE}
                width={1}
                dash="3 4"
              />
            </>
          ),
        }
      },
    }
  },
  supertrend: () => {
    const { bars } = HOURLY
    const { line, up } = supertrend(
      bars.map((bar) => bar.high),
      bars.map((bar) => bar.low),
      closes(),
      10,
      3,
    )
    return {
      candles: HOURLY,
      until: UNTIL,
      least: LEAST,
      fit: [line],
      draw: (plot) => ({
        over: runs(plot.from, plot.to, (i) => up[i]).map(
          ([from, to, rising]) => (
            <Stroke
              key={from}
              d={pathOf(plot, line, plot.y, from, to)}
              color={rising ? 'var(--up-fill)' : 'var(--down-fill)'}
              width={2.25}
            />
          ),
        ),
      }),
    }
  },
  htf: () => {
    // On its four hour setting: a day at a time, 50 days is off this chart.
    // Each candle holds the answer of the last four hours that closed.
    const { bars } = HOURLY
    const lasts = bars.flatMap((_, i) => (i % 4 === 3 ? [i] : []))
    const slow = ema(
      lasts.map((i) => bars[i].close),
      50,
    )
    const line = bars.map((_, i) => slow[Math.floor(i / 4) - 1] ?? null)
    return {
      candles: HOURLY,
      until: UNTIL,
      least: LEAST,
      fit: [line],
      draw: (plot) => ({
        under: runs(
          plot.from,
          plot.to,
          (i) => bars[i].close >= (line[i] ?? 0),
        ).map(([from, to, above]) => (
          <rect
            key={from}
            x={plot.x(from) - plot.pitch / 2}
            width={(to - from + 1) * plot.pitch}
            height={plot.height}
            fill={above ? 'var(--up-wash)' : 'var(--down-wash)'}
            opacity={0.6}
          />
        )),
        over: (
          <Stroke
            d={runs(plot.from, plot.to, () => true)
              .map(([from, to]) => {
                let d = ''
                for (let i = from; i <= to; i += 1) {
                  const y = plot.y(line[i] ?? 0).toFixed(1)
                  const left = (plot.x(i) - plot.pitch / 2).toFixed(1)
                  d += i === from ? `M${left} ${y}` : `H${left}V${y}`
                }
                return `${d}H${plot.x(to).toFixed(1)}`
              })
              .join('')}
            color={HUE}
            width={2.25}
          />
        ),
      }),
    }
  },
  'ema-cross': () => {
    const { lines, trades } = emaCross(HOURLY.bars)
    return {
      candles: HOURLY,
      until: 364,
      least: 60,
      fit: [lines.fast, lines.slow],
      draw: (plot) => {
        const own = drawTrades(plot, trades)
        return {
          ...own,
          over: (
            <>
              <Stroke
                d={pathOf(plot, lines.slow, plot.y)}
                color={SECOND}
                width={1.5}
              />
              <Stroke
                d={pathOf(plot, lines.fast, plot.y)}
                color={HUE}
                width={2}
              />
              {own.over}
            </>
          ),
        }
      },
    }
  },
  'rsi-reversion': () => {
    const { lines, trades } = rsiReversion(QUARTERS.bars)
    return {
      candles: QUARTERS,
      until: 432,
      least: 74,
      strip: 0.32,
      fit: [lines.trend],
      draw: (plot) => {
        const own = drawTrades(plot, trades)
        return {
          ...own,
          under: (
            <>
              {drawRsi(plot, lines.rsi)}
              {own.under}
            </>
          ),
          over: (
            <>
              <Stroke
                d={pathOf(plot, lines.trend, plot.y)}
                color={SECOND}
                width={1.5}
              />
              {own.over}
            </>
          ),
        }
      },
    }
  },
  breakout: () => {
    const { bars } = HOURLY
    const { lines, trades } = breakout(bars)
    return {
      candles: HOURLY,
      until: 388,
      least: 60,
      strip: 0.16,
      fit: [lines.upper],
      draw: (plot) => {
        const own = drawTrades(plot, trades)
        const most = Math.max(
          ...bars.slice(plot.from, plot.to).map((bar) => bar.volume),
        )
        const body = bodyOf(plot.pitch)
        const floor = plot.height + plot.strip
        let volume = ''
        for (let i = plot.from; i < plot.to; i += 1) {
          const tall = Math.max(
            1,
            Math.round((bars[i].volume / most) * (plot.strip - 4)),
          )
          const left = Math.floor(plot.x(i)) - (body - 1) / 2
          volume += `M${left} ${floor}h${body}v-${tall}h-${body}z`
        }
        return {
          ...own,
          under: (
            <>
              <path
                d={volume}
                fill="color-mix(in oklab, var(--foreground) 20%, transparent)"
                shapeRendering="crispEdges"
              />
              {own.under}
            </>
          ),
          over: (
            <>
              <Stroke
                d={pathOf(plot, lines.lower, plot.y)}
                color={SECOND}
                width={1.25}
                dash="3 4"
              />
              <Stroke d={pathOf(plot, lines.upper, plot.y)} color={HUE} />
              {own.over}
            </>
          ),
        }
      },
    }
  },
}

const made: Partial<Record<ScriptPictureKind, Picture>> = {}

export const ScriptPicture = memo(function ScriptPicture({
  kind,
  hue,
  className,
}: {
  kind: ScriptPictureKind
  /** The colour of its own line: the page it is on. */
  hue: string
  className?: string
}) {
  const picture = (made[kind] ??= PICTURES[kind]())
  return <MarketPicture {...picture} hue={hue} className={className} />
})
