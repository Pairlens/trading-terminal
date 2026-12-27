// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The chart of the replay. It moves with every frame, so it is one SVG with a
// path per colour and a few labels over it.
import { cx } from '@pairlens/design-system/classes'
import { ticks } from './clock'
import type { Frame } from './clock'

const WIDTH = 1000
const HEIGHT = 500
/** Empty candles on the right, before the price axis. */
const ROOM = 4
const VOLUME = 90

const n = (value: number) => value.toFixed(1)

/** Dogecoin costs a few cents, so it needs more than two decimals. */
export function price(value: number): string {
  const digits = value < 1 ? 4 : 0
  return value.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
}

export function ReplayChart({ frame, label }: { frame: Frame; label: string }) {
  const { candles, offset } = frame
  const air = (frame.high - frame.low) * 0.12
  const high = frame.high + air
  const low = frame.low - air * 2.2
  const step = WIDTH / (candles.length - 1 + ROOM)
  const x = (at: number) => (at + 0.5) * step
  const y = (value: number) => ((high - value) / (high - low)) * HEIGHT
  const top = (value: number) => `${((y(value) / HEIGHT) * 100).toFixed(2)}%`

  const wide = step * 0.62
  const most = Math.max(...candles.map(({ volume }) => volume)) || 1
  const paths = { up: ['', ''], down: ['', ''] }
  candles.forEach((candle, at) => {
    const side = candle.close >= candle.open ? paths.up : paths.down
    const middle = x(at + offset)
    const left = middle - wide / 2
    const body = y(Math.max(candle.open, candle.close))
    const tall = Math.max(1.2, Math.abs(y(candle.open) - y(candle.close)))
    const bar = (candle.volume / most) * VOLUME
    side[0] += `M${n(left)} ${HEIGHT}v${n(-bar)}h${n(wide)}v${n(bar)}z`
    side[1] += `M${n(middle)} ${n(y(candle.high))}V${n(y(candle.low))}M${n(left)} ${n(body)}h${n(wide)}v${n(tall)}h${n(-wide)}z`
  })
  const grid = ticks(low, high)
  const rises = frame.change >= 0

  return (
    <div className="desk-chart browser-chart">
      <div className="desk-chart-plot">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={label}
        >
          <path
            className="desk-chart-grid"
            d={grid.map((value) => `M0 ${n(y(value))}H${WIDTH}`).join('')}
          />
          <path className="desk-chart-up desk-volume" d={paths.up[0]} />
          <path className="desk-chart-down desk-volume" d={paths.down[0]} />
          <path className="desk-chart-up" d={paths.up[1]} />
          <path className="desk-chart-down" d={paths.down[1]} />
          <path
            className="desk-chart-line"
            d={`M0 ${n(y(frame.price))}H${WIDTH}`}
            style={{ stroke: 'var(--foreground)' }}
          />
        </svg>
        {frame.marks.map(({ at, name, side }) => {
          const candle = candles[Math.round(at - offset)]
          return (
            <span
              key={name}
              className={cx('desk-mark browser-mark', `browser-mark-${side}`)}
              style={{
                left: `${((x(at) / WIDTH) * 100).toFixed(2)}%`,
                top: top(side === 'over' ? candle.high : candle.low),
              }}
            >
              {name}
            </span>
          )
        })}
      </div>
      <div className="desk-chart-axis" aria-hidden="true">
        {grid
          .filter((value) => Math.abs(y(value) - y(frame.price)) > 44)
          .map((value) => (
            <span key={value} style={{ top: top(value) }}>
              {price(value)}
            </span>
          ))}
        <span
          className="desk-price"
          style={{
            top: top(frame.price),
            background: rises ? 'var(--up)' : 'var(--down)',
          }}
        >
          {price(frame.price)}
        </span>
      </div>
    </div>
  )
}
