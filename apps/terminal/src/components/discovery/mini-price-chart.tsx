// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import {
  memo,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'

import type { SparklineState, SparklineWindow } from '@/hooks/use-sparkline'
import type { SparklineGeometry } from '@/lib/sparkline-path'
import {
  buildSparkline,
  skeletonValues,
  sparklineUpTo,
} from '@/lib/sparkline-path'
import { useSparkline } from '@/hooks/use-sparkline'
import { prefersReducedMotion } from '@/lib/motion/reduced-motion'

// ---------------------------------------------------------------------------
// The mini price chart that rides along every discovery row.
//
// Plain SVG, not the WebGL chart engine: a discovery list can have dozens of
// these on screen at once. The line is a trend cue next to the 24h number, so
// there are no axes: one line, and a dot where it stands now. A panel that is
// ABOUT one instrument draws it large and asks for the wash under it (`area`).
//
// Two things make it survive a docked pane at 300px. The box is sized in CSS,
// not props, with the path stretched to fit (`preserveAspectRatio="none"` plus
// a non-scaling stroke), so a caller can hand it a container query and the
// geometry follows without re-computing. And colour comes from `currentColor`,
// so up and down ride the theme's own money colours.
//
// It draws itself in when it arrives, one row after the other down a list, and
// once more when the pointer enters its row. Pointing at the chart itself cuts
// the line where the pointer is. All three write to the drawing directly: a
// row must not re-render sixty times a second for a flourish.
// ---------------------------------------------------------------------------

/** Internal coordinate space. The rendered box comes from CSS. */
const VIEW_W = 100
const VIEW_H = 32
const VIEW_PAD = 4

const DEFAULT_BOX = 'h-[22px] w-16'

/** Shared by every stroke so the three states are visually one object. */
const STROKE = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.75,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  // The box is stretched to fit its slot; the line should not thicken or
  // thin with it.
  vectorEffect: 'non-scaling-stroke',
} as const

/** A dot, as a line of no length with round ends: it stays a circle in a
 *  stretched box, where a `<circle>` would come out as an egg. */
const dotPath = (x: number, y: number) => `M${x},${y}h0.01`

/**
 * The part of the loading shimmer that travels: a rectangle the CSS moves,
 * clipping the line it is pointed at. Not a dash offset, because a
 * non-scaling stroke is dashed in device pixels and a stretched box would show
 * a fraction of the line.
 */
function ClipWindow({ className }: { className: string }) {
  return (
    <rect
      className={className}
      x={-VIEW_PAD}
      y={-VIEW_H}
      width="25%"
      height={VIEW_H * 3}
    />
  )
}

/**
 * How a finished line is painted.
 *
 * 'auto' is the rule everywhere a chart sits beside a price: green when the
 * window closed up, red when it closed down. 'muted' is for the one caller
 * that already said the opposite in words: a prediction card whose 24h line
 * reads "unchanged" must not draw a green arc beside it, because over a month
 * of daily closes almost every contract is up or down on the window and the
 * colour would be arguing with the delta. 'up' and 'down' are for a row whose
 * number covers a different window from its line: the two must not disagree.
 */
export type SparklineTone = 'auto' | 'muted' | 'up' | 'down'

/** When the last chart started drawing, so the next one waits its turn. */
let lastStart = 0

/** 45ms after the one before it, and never more than a moment from now. */
function takeTurn(): number {
  const now = performance.now()
  lastStart = Math.min(Math.max(now, lastStart + 45), now + 700)
  return lastStart - now
}

/**
 * Draws the line in, replays it for the row, and follows the pointer.
 *
 * Returns the ref for the finished line and its dot. The React attributes
 * always hold the whole line, so whatever interrupts this leaves a complete
 * chart behind.
 */
function useDrawnLine(geometry: SparklineGeometry | null) {
  const lineRef = useRef<SVGPathElement>(null)
  const dotRef = useRef<SVGPathElement>(null)
  const latest = useRef(geometry)
  latest.current = geometry
  const ready = geometry !== null

  useEffect(() => {
    const line = lineRef.current
    const dot = dotRef.current
    const svg = line?.ownerSVGElement
    if (!ready || !line || !dot || !svg) return

    let frame = 0
    const show = (fraction: number) => {
      const now = latest.current
      if (!now) return
      const cut = sparklineUpTo(now.points, fraction)
      line.setAttribute('d', cut.line)
      dot.setAttribute('d', dotPath(cut.x, cut.y))
    }
    const draw = (duration: number, delay: number) => {
      cancelAnimationFrame(frame)
      const start = performance.now() + delay
      const step = (now: number) => {
        const t = Math.min(1, Math.max(0, (now - start) / duration))
        show(1 - (1 - t) ** 3)
        if (t < 1) frame = requestAnimationFrame(step)
      }
      show(0)
      frame = requestAnimationFrame(step)
    }

    const still = prefersReducedMotion()
    if (!still) draw(760, takeTurn())

    const row = svg.closest('a, button, [data-spark-row]')
    const replay = () => {
      if (!still) draw(420, 0)
    }
    const point = (event: PointerEvent) => {
      const box = svg.getBoundingClientRect()
      if (event.pointerType !== 'mouse' || box.width === 0) return
      cancelAnimationFrame(frame)
      show(Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)))
    }
    const release = () => show(1)
    row?.addEventListener('pointerenter', replay)
    svg.addEventListener('pointermove', point)
    svg.addEventListener('pointerleave', release)
    return () => {
      cancelAnimationFrame(frame)
      show(1)
      row?.removeEventListener('pointerenter', replay)
      svg.removeEventListener('pointermove', point)
      svg.removeEventListener('pointerleave', release)
    }
  }, [ready])

  return { lineRef, dotRef }
}

export function MiniPriceChartView({
  values,
  state,
  seed,
  animate = true,
  className,
  tone = 'auto',
  area = false,
  live,
  ref,
}: {
  values: Array<number>
  state: SparklineState
  /** Keeps a row's loading shape stable, and unlike its neighbours'. */
  seed?: string
  /** Colour rule for the finished line. Defaults to up/down. */
  tone?: SparklineTone
  /**
   * Whether this chart is on screen. A list holds far more charts than it
   * shows, and an infinite shimmer on every one of them is real compositing
   * work for pixels nobody is looking at: off screen, the placeholder holds
   * still.
   */
  animate?: boolean
  /** Sizing and responsive visibility: callers own the box. */
  className?: string
  /** A wash under the line, for a chart big enough to have an under. */
  area?: boolean
  /**
   * The price right now, from the same venue the closes came from. The line
   * ends on it, and a ring leaves the dot each time it moves.
   */
  live?: number
  /** Lands on the chart's box, whichever state it is in. */
  ref?: React.Ref<HTMLSpanElement>
}) {
  const { t } = useTranslation()
  const rawId = useId()
  // useId's delimiters are not valid inside a `url(#…)` reference.
  const clipId = `spark-clip-${rawId.replace(/[^a-zA-Z0-9]/g, '')}`

  const geometry = useMemo(
    () =>
      state === 'ready'
        ? buildSparkline(
            live === undefined || values.length < 2
              ? values
              : [...values, live],
            VIEW_W,
            VIEW_H,
            VIEW_PAD,
          )
        : null,
    [state, values, live],
  )
  const { lineRef, dotRef } = useDrawnLine(geometry)

  // A wider pad than the real line uses: the placeholder should sit inside
  // the eventual chart's envelope, so the reveal reads as the line resolving
  // rather than as one shape being replaced by a taller one.
  const skeleton = useMemo(
    () =>
      state === 'loading'
        ? buildSparkline(
            skeletonValues(seed ?? 'pairlens'),
            VIEW_W,
            VIEW_H,
            VIEW_PAD * 2,
          )
        : null,
    [state, seed],
  )

  return (
    // One box in every state, always the same size, so a chart arriving never
    // nudges the row and the viewport observer never loses its target.
    <span
      ref={ref}
      className={cn(
        'relative block shrink-0',
        DEFAULT_BOX,
        geometry && tone !== 'muted'
          ? tone === 'up' || (tone === 'auto' && geometry.up)
            ? 'text-up'
            : 'text-down'
          : 'text-muted-foreground',
        className,
      )}
    >
      {geometry && live !== undefined && (
        <span
          key={live}
          aria-hidden
          className="spark-ring"
          style={{
            left: `${(geometry.lastX / VIEW_W) * 100}%`,
            top: `${(geometry.lastY / VIEW_H) * 100}%`,
          }}
        />
      )}
      <svg
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        preserveAspectRatio="none"
        className="absolute inset-0 size-full overflow-visible"
        // Only the finished chart says anything; the placeholder and the
        // nothing-to-show line are decoration, and the row already reads out
        // its price and change.
        {...(geometry
          ? { role: 'img', 'aria-label': t('common.trendAriaLabel') }
          : { 'aria-hidden': true })}
      >
        {geometry ? (
          <>
            {area && (
              <path
                className="spark-fade-in"
                d={geometry.area}
                fill="currentColor"
                fillOpacity={0.14}
              />
            )}
            <path {...STROKE} d={geometry.line} stroke="var(--raised)" />
            <path {...STROKE} ref={lineRef} d={geometry.line} />
            <path
              {...STROKE}
              ref={dotRef}
              d={dotPath(geometry.lastX, geometry.lastY)}
              strokeWidth={4.8}
            />
          </>
        ) : skeleton ? (
          <>
            <path {...STROKE} d={skeleton.line} stroke="var(--raised)" />
            {/* A short segment travelling the same path: the shimmer. */}
            {animate && (
              <>
                <defs>
                  <clipPath id={clipId} clipPathUnits="userSpaceOnUse">
                    <ClipWindow className="spark-sweep-window" />
                  </clipPath>
                </defs>
                <path
                  {...STROKE}
                  className="spark-sweep"
                  d={skeleton.line}
                  clipPath={`url(#${clipId})`}
                  strokeOpacity={0.45}
                />
              </>
            )}
          </>
        ) : (
          // Nothing to show: settle to a flat line, dimmer than the skeleton,
          // so "this venue has no history for this pair" is legible as an
          // answer rather than as a chart that never loaded.
          <line
            {...STROKE}
            className="spark-fade-in"
            x1={0}
            x2={VIEW_W}
            y1={VIEW_H / 2}
            y2={VIEW_H / 2}
            strokeOpacity={0.22}
          />
        )}
      </svg>
    </span>
  )
}

/** A little slack so a chart is fetched just before it is scrolled into view. */
const PREFETCH_MARGIN = '120px'

/**
 * The same chart, wired to its own candle fetch.
 *
 * Deliberately its own component rather than a hook call up in the row: rows
 * are memoized and re-render on every ticker tick, and candles arriving an
 * async beat later should repaint the sparkline, not the whole list item.
 *
 * It fetches only while on screen. Mounting is not a good enough signal —
 * the markets card grid is not virtualized, so every loaded page is mounted
 * whether or not anyone has scrolled to it, and without this gate opening
 * that view would queue a REST call per card.
 */
export const MiniPriceChart = memo(function MiniPriceChart({
  market,
  pair,
  className,
  historyWindow,
  tone,
  area,
  live,
  allowWildcardProvider,
  poolAddress,
}: {
  /** Venue to price the trend against — already resolved for the asset class. */
  market: string | undefined
  pair: string | undefined
  className?: string
  /** Colour rule for the finished line; see `SparklineTone`. */
  tone?: SparklineTone
  /** A wash under the line; see `MiniPriceChartView`. */
  area?: boolean
  /** The price right now on `market`, so the line ends on it. */
  live?: number
  /**
   * Span to draw, when a day of hourly closes is the wrong one. Prediction
   * outcomes ask for a month: their 24h move is already its own column, so
   * the line earns its space by showing the arc the day cannot.
   */
  historyWindow?: SparklineWindow
  /**
   * Let a provider that declares every market draw this line. See
   * `SparklineOptions` — a DEX pool is the only caller that needs it, and the
   * only one where the strict probe has nothing to resolve.
   */
  allowWildcardProvider?: boolean
  /** The exact DEX pool to draw. */
  poolAddress?: string
}) {
  const [inView, setInView] = useState(false)
  const observerRef = useRef<IntersectionObserver | null>(null)

  // A callback ref, not an effect: the rendered element swaps between the
  // empty slot and the <svg> when candles land, and the observer has to
  // follow it across that swap.
  const observe = useCallback((node: Element | null) => {
    observerRef.current?.disconnect()
    observerRef.current = null
    if (!node) return
    const observer = new IntersectionObserver(
      (entries) => setInView(entries.some((e) => e.isIntersecting)),
      { rootMargin: PREFETCH_MARGIN },
    )
    observer.observe(node)
    observerRef.current = observer
  }, [])

  useEffect(() => () => observerRef.current?.disconnect(), [])

  const { values, state } = useSparkline(market, pair, inView, historyWindow, {
    allowWildcardProvider: allowWildcardProvider ?? false,
    ...(poolAddress ? { poolAddress } : {}),
  })
  return (
    <MiniPriceChartView
      ref={observe}
      values={values}
      state={state}
      seed={pair}
      animate={inView}
      className={className}
      {...(tone ? { tone } : {})}
      area={area ?? false}
      {...(live !== undefined ? { live } : {})}
    />
  )
})
