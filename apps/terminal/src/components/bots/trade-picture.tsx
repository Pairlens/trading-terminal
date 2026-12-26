// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a bot did, on the price it did it at.
 *
 * Every trade is a block: as wide as it lasted, as tall as the price moved
 * between its entry and its exit, green when it made money. Under the price,
 * the same trades again by what they made, because a tall block on a small
 * size is not a big win.
 */
import { cn } from '@pairlens/ui'
import { useMemo } from 'react'

export type PictureTrade = {
  id: string
  from: number
  to: number
  entry: number
  exit: number
  pnl: number
  kind: 'closed' | 'open' | 'prevented'
}

export type PicturePoint = { ts: number; price: number }

/** Round prices inside the range, about as many as there is room for. */
export function niceTicks(low: number, high: number, about = 4): Array<number> {
  const span = high - low
  if (!(span > 0)) return []
  const raw = span / about
  const power = 10 ** Math.floor(Math.log10(raw))
  const step =
    [1, 2, 2.5, 5, 10].map((m) => m * power).find((m) => m >= raw) ?? raw
  const ticks: Array<number> = []
  for (let v = Math.ceil(low / step) * step; v < high; v += step) ticks.push(v)
  return ticks
}

/** A price on the axis, with the decimals its steps need and no more. */
export function tickText(value: number, step: number): string {
  const digits = step > 0 ? Math.max(0, -Math.floor(Math.log10(step))) : 2
  return value.toLocaleString(undefined, {
    maximumFractionDigits: Math.min(12, digits + (step < 1 ? 1 : 0)),
  })
}

/** The tallest a trade gets in the strip that shows what each one made. */
const BAR = 28

/** Room a label needs before it may stand next to another, in percent. */
const LABEL_ROOM = 6

function labelled(
  trades: Array<PictureTrade>,
  middle: (t: PictureTrade) => number,
) {
  const done = trades.filter((trade) => trade.kind === 'closed')
  const best = done.reduce<PictureTrade | null>(
    (most, t) => (t.pnl > 0 && t.pnl > (most?.pnl ?? 0) ? t : most),
    null,
  )
  const worst = done.reduce<PictureTrade | null>(
    (most, t) => (t.pnl < 0 && t.pnl < (most?.pnl ?? 0) ? t : most),
    null,
  )
  const shown = new Set<string>()
  const taken: Record<'up' | 'down', Array<number>> = { up: [], down: [] }
  const place = (trade: PictureTrade) => {
    const side = trade.pnl > 0 ? 'up' : 'down'
    const at = middle(trade)
    if (taken[side].some((other) => Math.abs(other - at) < LABEL_ROOM)) return
    taken[side].push(at)
    shown.add(trade.id)
  }
  if (best) place(best)
  if (worst) place(worst)
  if (done.length < 10) for (const trade of done) place(trade)
  return shown
}

export function TradePicture({
  label,
  line,
  trades,
  span,
  halt = null,
  note = null,
  hot = null,
  onHot,
  money,
  className,
}: {
  label: string
  line: ReadonlyArray<PicturePoint>
  trades: Array<PictureTrade>
  /** First and last moment on the picture. */
  span: [number, number]
  /** Where something stopped the bot for good. */
  halt?: { at: number; text: string } | null
  /** Said on the picture when there is nothing to draw. */
  note?: string | null
  /** The trade somebody is pointing at, here or in the list. */
  hot?: string | null
  onHot?: (id: string | null) => void
  money: (value: number) => string
  className?: string
}) {
  const [start, end] = span
  const x = (ts: number) =>
    Math.max(0, Math.min(100, ((ts - start) / Math.max(1, end - start)) * 100))

  const [low, high] = useMemo(() => {
    let lo = Infinity
    let hi = -Infinity
    const see = (value: number) => {
      if (value < lo) lo = value
      if (value > hi) hi = value
    }
    for (const point of line) see(point.price)
    for (const trade of trades) {
      see(trade.entry)
      see(trade.exit)
    }
    if (!Number.isFinite(lo)) return [0, 1]
    const pad = (hi - lo || Math.abs(hi) || 1) * 0.06
    return [lo - pad, hi + pad]
  }, [line, trades])
  const y = (value: number) => ((high - value) / (high - low)) * 100

  const path = useMemo(
    () =>
      line
        .map(
          (point, i) =>
            `${i ? 'L' : 'M'}${(((point.ts - start) / Math.max(1, end - start)) * 1000).toFixed(1)} ${(((high - point.price) / (high - low)) * 1000).toFixed(1)}`,
        )
        .join(''),
    [line, start, end, high, low],
  )

  const ticks = niceTicks(low, high)
  const most = Math.max(1e-12, ...trades.map((trade) => Math.abs(trade.pnl)))
  const middle = (trade: PictureTrade) => (x(trade.from) + x(trade.to)) / 2
  const named = labelled(trades, middle)
  const haltAt = halt ? x(halt.at) : 0

  return (
    <div
      role="img"
      aria-label={label}
      className={cn('flex min-h-0 flex-1 flex-col select-none', className)}
    >
      <div className="relative mr-[62px] min-h-[150px] flex-1">
        {trades.map((trade) => {
          const a = y(trade.entry)
          const b = y(trade.exit)
          return (
            <i
              key={trade.id}
              aria-hidden
              onPointerEnter={() => onHot?.(trade.id)}
              onPointerLeave={() => onHot?.(null)}
              className={cn(
                'absolute min-h-[5px] min-w-[4px] rounded-[5px] transition-[opacity,background-color,scale] duration-300 ease-settle starting:scale-y-0 starting:opacity-0',
                fillOf(trade),
                hot !== null && hot !== trade.id && 'opacity-20',
              )}
              style={{
                left: `${x(trade.from)}%`,
                width: `${Math.max(0.4, x(trade.to) - x(trade.from))}%`,
                top: `${Math.min(a, b)}%`,
                height: `${Math.abs(a - b)}%`,
              }}
            />
          )
        })}
        <svg
          aria-hidden
          viewBox="0 0 1000 1000"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 size-full overflow-visible"
        >
          <path
            d={path}
            fill="none"
            stroke="var(--foreground)"
            strokeWidth={2}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {ticks
          .filter((value) => y(value) > 4 && y(value) < 96)
          .map((value) => (
            <span
              key={value}
              aria-hidden
              className="absolute left-[calc(100%+8px)] -translate-y-1/2 font-mono text-[11.5px] leading-none text-muted-foreground"
              style={{ top: `${y(value)}%` }}
            >
              {tickText(value, ticks[1] - ticks[0])}
            </span>
          ))}
        {halt ? (
          <div
            className="pointer-events-none absolute top-0 -bottom-[104px] z-10 border-l-2 border-(--solid)"
            style={{ left: `${haltAt}%` }}
          >
            <span
              className={cn(
                'absolute top-0 bg-solid px-2.5 py-1.5 text-[12.5px] leading-none font-semibold whitespace-nowrap text-solid-foreground',
                haltAt > 60
                  ? 'right-0 rounded-l-[9px]'
                  : 'left-0 rounded-r-[9px]',
              )}
            >
              {halt.text}
            </span>
          </div>
        ) : null}
        {note ? (
          <span className="absolute top-0 left-0 rounded-chip bg-solid px-[11px] py-[7px] text-[13px] leading-tight font-semibold text-solid-foreground">
            {note}
          </span>
        ) : null}
      </div>

      <div
        aria-hidden
        className="relative mr-[62px] h-[98px] shrink-0 border-t border-key"
      >
        {trades.map((trade) => {
          const up = trade.pnl > 0
          const tall = Math.max(3, (Math.abs(trade.pnl) / most) * BAR)
          const side = up ? 'bottom' : 'top'
          return (
            <span key={trade.id}>
              <i
                onPointerEnter={() => onHot?.(trade.id)}
                onPointerLeave={() => onHot?.(null)}
                className={cn(
                  'absolute min-w-[4px] rounded-[4px] transition-[opacity,background-color,height] duration-200',
                  fillOf(trade),
                  hot !== null && hot !== trade.id && 'opacity-20',
                )}
                style={{
                  left: `${x(trade.from)}%`,
                  width: `${Math.max(0.4, x(trade.to) - x(trade.from))}%`,
                  height: tall,
                  [side]: '50%',
                }}
              />
              {named.has(trade.id) || hot === trade.id ? (
                <b
                  className={cn(
                    'absolute -translate-x-1/2 font-display text-[12.5px] leading-none font-semibold whitespace-nowrap tabular-nums',
                    up ? 'text-up' : trade.pnl < 0 ? 'text-down' : '',
                  )}
                  style={{
                    left: `clamp(24px, ${middle(trade)}%, calc(100% - 24px))`,
                    [side]: `calc(50% + ${tall + 5}px)`,
                  }}
                >
                  {money(trade.pnl)}
                </b>
              ) : null}
            </span>
          )
        })}
      </div>
    </div>
  )
}

function fillOf(trade: PictureTrade): string {
  if (trade.kind === 'open') return 'bg-key'
  if (trade.kind === 'prevented') return 'bg-raised'
  return trade.pnl > 0 ? 'bg-up-fill' : 'bg-down-fill'
}
