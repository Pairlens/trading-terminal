// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The chart on the example desks, drawn once as SVG: it has to be on the page
// before any script, and there are up to three at a time. The real engine is on
// /charts.
import type { Asset, Candle } from '@/lib/market'
import { ASSETS, exits, money, study } from '@/lib/market'

const WIDTH = 1000
const HEIGHT = 500
/** Empty candles on the right, before the price axis. */
const ROOM = 6
const VOLUME = 74

export interface Mark {
  /** Index into the candles on the chart. */
  at: number
  text: string
}

export interface CandleChartProps {
  asset: Asset
  /** What the assistant drew on it. */
  drawn?: 'plan' | 'trend' | 'exits'
  /** Labels over the volume bars. */
  marks?: ReadonlyArray<Mark>
}

interface Line {
  price: number
  color: string
}

const n = (value: number) => value.toFixed(1)

function candlePaths(
  candles: ReadonlyArray<Candle>,
  step: number,
  y: (price: number) => number,
) {
  const paths = {
    up: { volume: '', wick: '', body: '' },
    down: { volume: '', wick: '', body: '' },
  }
  const width = step * 0.62
  const most = Math.max(...candles.map((c) => c.volume)) || 1
  candles.forEach((candle, i) => {
    const side = candle.close >= candle.open ? paths.up : paths.down
    const middle = (i + 0.5) * step
    const left = middle - width / 2
    const top = y(Math.max(candle.open, candle.close))
    const tall = Math.max(1.2, Math.abs(y(candle.open) - y(candle.close)))
    const bar = (candle.volume / most) * VOLUME
    side.wick += `M${n(middle)} ${n(y(candle.high))}V${n(y(candle.low))}`
    side.body += `M${n(left)} ${n(top)}h${n(width)}v${n(tall)}h${n(-width)}z`
    if (candle.volume) {
      side.volume += `M${n(left)} ${n(HEIGHT - bar)}h${n(width)}v${n(bar)}h${n(-width)}z`
    }
  })
  return { ...paths, most }
}

/** Round prices, about six of them. */
function gridPrices(low: number, high: number): Array<number> {
  const raw = (high - low) / 6
  const unit = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((q) => q * unit).find((q) => q >= raw)!
  const prices: Array<number> = []
  for (let p = Math.ceil(low / step) * step; p < high; p += step) prices.push(p)
  return prices
}

export function CandleChart({ asset, drawn, marks = [] }: CandleChartProps) {
  const { shown, close, stop, target, trend } = study(asset)
  const steps = drawn === 'exits' ? exits(asset) : []
  const prices = steps.map((exit) => exit.price)
  const top = Math.max(...shown.map((c) => c.high), ...prices)
  const bottom = Math.min(...shown.map((c) => c.low), ...prices)
  const air = (top - bottom) * 0.07
  const high = top + air
  const low = bottom - air * 2.2

  const step = WIDTH / (shown.length + ROOM)
  const x = (i: number) => (i + 0.5) * step
  const y = (price: number) => ((high - price) / (high - low)) * HEIGHT
  const percent = (price: number) => (y(price) / HEIGHT) * 100

  const last: Line = { price: close, color: 'var(--foreground)' }
  const lines: Array<Line> =
    drawn === 'plan'
      ? [
          { price: target, color: 'var(--up)' },
          last,
          { price: stop, color: 'var(--down)' },
        ]
      : [
          ...steps.map(({ kind, price }) => ({
            price,
            color: kind === 'stop' ? 'var(--down)' : 'var(--up)',
          })),
          last,
        ]

  const candles = candlePaths(shown, step, y)
  const grid = gridPrices(low, high)
  const ticks = grid.filter(
    (price) =>
      y(price) > 12 &&
      lines.every(
        (line) => Math.abs(percent(line.price) - percent(price)) > 4.4,
      ),
  )
  const planLeft = x(shown.length - 26)
  const zone = (from: number, to: number) => ({
    x: n(planLeft),
    y: n(y(from)),
    width: n(WIDTH - planLeft),
    height: n(y(to) - y(from)),
  })

  // The trend is one line that changes side: an up part and a down part.
  let above = ''
  let below = ''
  const turns: Array<{ at: number; up: boolean }> = []
  if (drawn === 'trend') {
    trend.forEach(({ up, price }, i) => {
      const before = i ? trend[i - 1].up : up
      const move = i && before === up ? 'L' : 'M'
      const height = Math.min(HEIGHT, Math.max(0, y(price)))
      const point = `${move}${n(x(i))} ${n(height)}`
      if (up) below += point
      else above += point
      if (before !== up) turns.push({ at: i, up })
    })
  }

  return (
    <div className="desk-chart">
      <div className="desk-chart-plot">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={`${ASSETS[asset].name} candles in December 2026, last price ${money(asset, close)} dollars`}
        >
          <path
            className="desk-chart-grid"
            d={grid.map((price) => `M0 ${n(y(price))}H${WIDTH}`).join('')}
          />
          {drawn === 'plan' && (
            <>
              <rect className="desk-chart-win" {...zone(target, close)} />
              <rect className="desk-chart-lose" {...zone(close, stop)} />
            </>
          )}
          <path className="desk-chart-up desk-volume" d={candles.up.volume} />
          <path
            className="desk-chart-down desk-volume"
            d={candles.down.volume}
          />
          <path className="desk-chart-up" d={candles.up.wick} />
          <path className="desk-chart-down" d={candles.down.wick} />
          <path className="desk-chart-up" d={candles.up.body} />
          <path className="desk-chart-down" d={candles.down.body} />
          {above && (
            <path
              className="desk-chart-line desk-draws"
              pathLength={1}
              d={above}
              style={{ stroke: 'var(--down)', strokeWidth: 2.8 }}
            />
          )}
          {below && (
            <path
              className="desk-chart-line desk-draws"
              pathLength={1}
              d={below}
              style={{ stroke: 'var(--up)', strokeWidth: 2.8 }}
            />
          )}
          {lines.map(({ price, color }) => (
            <path
              key={price}
              className="desk-chart-line desk-draws"
              pathLength={1}
              d={`M0 ${n(y(price))}H${WIDTH}`}
              style={{ stroke: color }}
            />
          ))}
        </svg>
        {turns.map(({ at, up }) => (
          <span
            key={at}
            className="desk-mark"
            style={{
              left: `${(x(at) / WIDTH) * 100}%`,
              top: `${percent(up ? shown[at].low : shown[at].high)}%`,
              transform: `translate(-50%, ${up ? '8px' : 'calc(-100% - 8px)'})`,
              background: up ? 'var(--up)' : 'var(--down)',
            }}
          >
            {up ? 'Up' : 'Down'}
          </span>
        ))}
        {marks.map(({ at, text }) => (
          <span
            key={at}
            className="desk-mark"
            style={{
              left: `${(x(at) / WIDTH) * 100}%`,
              top: `${(1 - ((shown[at].volume / candles.most) * VOLUME) / HEIGHT) * 100}%`,
              transform: 'translate(-50%, calc(-100% - 8px))',
              background: 'var(--field-green)',
            }}
          >
            {text}
          </span>
        ))}
      </div>
      <div className="desk-chart-axis" aria-hidden="true">
        {ticks.map((price) => (
          <span key={price} style={{ top: `${percent(price)}%` }}>
            {price.toLocaleString('en-US')}
          </span>
        ))}
        {lines.map(({ price, color }) => (
          <span
            key={price}
            className="desk-price"
            style={{ top: `${percent(price)}%`, background: color }}
          >
            {money(asset, price)}
          </span>
        ))}
      </div>
    </div>
  )
}
