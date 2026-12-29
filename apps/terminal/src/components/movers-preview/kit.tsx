// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the preview cards of the Movers lists are made of. They all read in the
 * same order: what it is and what it costs, what it did, whether that is a
 * real move and why, what you need to act on it, and where a click goes.
 */
import { useRef } from 'react'
import { Activity, CircleHelp, TriangleAlert } from 'lucide-react'
import { Trans, useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui/lib/utils'
import type { InstrumentRef } from '@pairlens/shared/market-ref'
import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

import type { VerdictTone } from '@/lib/memecoins/verdict'
import type { LineOptions } from '@/lib/movers-preview/shapes'
import { CardKey } from '@/components/hover-card/row-hover'
import { useWatchKey } from '@/hooks/use-watch-key'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { formatMove } from '@/lib/format-move'
import { LINE_WIDTH, leaningBars, lineShape } from '@/lib/movers-preview/shapes'

// ── Numbers ──────────────────────────────────────────────────────────

/** `+3.1%`, and `+212%` where a decimal says nothing. */
export const moveText = (percent: number): string =>
  formatMove(percent, Math.abs(percent) >= 100 ? 0 : 1)

/** The same without the sign, for a sentence that says up or down. */
export const sizeText = (percent: number): string =>
  moveText(Math.abs(percent)).replace('+', '')

/** Which way it reads: 0.04% is neither up nor down. */
export const wayOf = (percent: number): 'up' | 'down' | 'flat' => {
  const shown = Number(percent.toFixed(1))
  return shown > 0 ? 'up' : shown < 0 ? 'down' : 'flat'
}

export const moveTone = (percent: number | null): string => {
  const way = percent === null ? 'flat' : wayOf(percent)
  return way === 'up' ? 'peek-up' : way === 'down' ? 'peek-down' : ''
}

export const shareText = (share: number): string =>
  `${(share * 100).toFixed(share < 0.1 ? 1 : 0)}%`

// ── Head ─────────────────────────────────────────────────────────────

export function Head({
  aside,
  name,
  picture,
  question,
  sub,
  value,
}: {
  aside?: ReactNode
  name: string
  picture: ReactNode
  /** The name is a question, which takes two lines. */
  question?: boolean
  sub?: ReactNode
  value: ReactNode
}) {
  return (
    <header className="flex items-center gap-[13px]">
      {picture}
      <div className="min-w-0 flex-1">
        {/* A name can carry marks that turn the text around it. */}
        <bdi
          className={cn(
            'font-display text-[1.2em] font-semibold tracking-[-0.025em]',
            question
              ? 'line-clamp-2 leading-[1.12] text-balance'
              : 'block truncate leading-[1.2]',
          )}
        >
          {name}
        </bdi>
        {sub && (
          <span className="mt-px block truncate text-[0.96em] leading-[1.25] text-quiet">
            {sub}
          </span>
        )}
        <p className="mt-[5px] flex flex-wrap items-baseline gap-x-2.5 gap-y-[3px]">
          <strong className="-ml-px font-display text-[2.08em] leading-none font-semibold tracking-[-0.05em] whitespace-nowrap tabular-nums">
            {value}
          </strong>
          {aside && (
            <span className="ml-auto min-w-0 truncate text-[0.96em] text-quiet">
              {aside}
            </span>
          )}
        </p>
      </div>
    </header>
  )
}

// ── What it did ──────────────────────────────────────────────────────

/** Undefined is still coming. Null, or a single point, is nothing to draw. */
export type LineValues = ReadonlyArray<number> | null | undefined

export function PriceLine({
  height = 80,
  label,
  mark,
  none,
  values,
  ...options
}: Omit<LineOptions, 'height'> & {
  height?: number
  /** What a screen reader calls it. */
  label: string
  /** A moment on it, as a place in `values`. */
  mark?: { at: number; text: string }
  /** What to say where there is no line. */
  none: string
  values: LineValues
}) {
  if (!values || values.length < 2) {
    return (
      <div
        className={cn(
          'mt-3 flex items-center justify-center text-center',
          values !== undefined && 'peek-unknown rounded-[12px] text-quiet',
        )}
        style={{ height }}
      >
        {values === undefined ? (
          <i aria-hidden className="peek-waiting h-0.5 w-full rounded-[1px]" />
        ) : (
          none
        )}
      </div>
    )
  }
  const { area, baseY, endY, line, rising } = lineShape(values, {
    height,
    ...options,
  })
  const markAt = mark && (mark.at / (values.length - 1)) * 100
  return (
    <div
      aria-label={label}
      className="relative mt-3"
      role="img"
      style={{ height }}
    >
      <svg
        aria-hidden
        className="absolute inset-0 size-full overflow-visible"
        preserveAspectRatio="none"
        viewBox={`0 0 ${LINE_WIDTH} ${height}`}
      >
        <path d={area} fill={rising ? 'var(--up-wash)' : 'var(--down-wash)'} />
        <path
          d={`M0 ${baseY.toFixed(1)}H${LINE_WIDTH}`}
          stroke="var(--lip)"
          strokeDasharray="2 4"
          vectorEffect="non-scaling-stroke"
        />
        <path
          d={line}
          fill="none"
          stroke={rising ? 'var(--up)' : 'var(--down)'}
          strokeLinejoin="round"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <i
        className={cn(
          'absolute -right-1 -mt-1 size-2 rounded-full',
          rising ? 'bg-up' : 'bg-down',
        )}
        style={{ top: endY }}
      />
      {mark && markAt !== undefined && (
        <>
          <i
            className="absolute inset-y-0 border-l-[1.5px] border-dotted border-quiet"
            style={{ left: `${markAt}%` }}
          />
          <span
            className="absolute -top-0.5 text-[0.92em] leading-none font-medium text-quiet"
            style={
              markAt > 50
                ? { right: `${102 - markAt}%` }
                : { left: `${markAt + 2}%` }
            }
          >
            {mark.text}
          </span>
        </>
      )}
    </div>
  )
}

export type Move = {
  label: string
  /** In per cent. Null reads "--". */
  value: number | null
  /** Where per cent is not what it is counted in. */
  text?: string
}

export function Moves({
  moves,
  note,
}: {
  moves: ReadonlyArray<Move>
  note?: ReactNode
}) {
  return (
    // One line. The note at its end is the first thing to go.
    <p className="peek-moves flex flex-wrap items-baseline gap-x-3 overflow-hidden whitespace-nowrap text-quiet">
      {moves.map(({ label, text, value }) => (
        <span key={label}>
          {label}
          <b
            className={cn(
              'ml-[5px] font-mono font-medium tracking-[-0.02em]',
              moveTone(value),
            )}
          >
            {text ?? (value === null ? '--' : moveText(value))}
          </b>
        </span>
      ))}
      {note && <span className="ml-auto">{note}</span>}
    </p>
  )
}

// ── Is it real? ──────────────────────────────────────────────────────

const TONE_ICON: Readonly<Record<VerdictTone, LucideIcon>> = {
  bad: TriangleAlert,
  one: TriangleAlert,
  none: Activity,
  unknown: CircleHelp,
}

export function Verdict({
  children,
  detail,
  title,
  tone,
}: {
  children?: ReactNode
  detail: ReactNode
  title: string
  tone: VerdictTone
}) {
  const Icon = TONE_ICON[tone]
  return (
    <section className="peek-verdict mt-2.5" data-tone={tone}>
      <h4
        className={cn(
          'grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2 rounded-t-[12px] px-3 py-[7px]',
          !children && 'rounded-b-[12px]',
        )}
      >
        <Icon aria-hidden className="size-[1.44em]" strokeWidth={2.25} />
        <span className="min-w-0">
          <b className="peek-verdict-title block font-display text-[1.24em] leading-[1.12] font-semibold tracking-[-0.03em] text-balance">
            {title}
          </b>
          <span className="mt-0.5 block text-[0.96em] leading-tight font-normal">
            {detail}
          </span>
        </span>
      </h4>
      {children && (
        <div className="grid grid-cols-1 gap-2.5 rounded-b-[12px] bg-well px-3 py-[11px]">
          {children}
        </div>
      )}
    </section>
  )
}

export type Fact = {
  label: ReactNode
  value: ReactNode
  /** Worth a second look. */
  look?: boolean
}

export function Facts({
  facts,
}: {
  facts: ReadonlyArray<Fact | false | null | undefined>
}) {
  const shown = facts.filter((fact) => fact != null && fact !== false)
  if (shown.length === 0) return null
  return (
    <dl className="grid grid-cols-1 gap-1.5 leading-[1.2]">
      {shown.map(({ label, look, value }, i) => (
        <div className="flex justify-between gap-2.5" key={i}>
          <dt className="max-w-[60%] shrink-0 text-quiet">{label}</dt>
          <dd
            className={cn(
              'min-w-0 text-right font-medium text-balance tabular-nums',
              look && 'font-semibold text-caution',
            )}
          >
            {value}
          </dd>
        </div>
      ))}
    </dl>
  )
}

export type Comparison = { label: string; value: number }

/** Its move beside the ones that could explain it. Its own comes first. */
export function CompareBars({ rows }: { rows: ReadonlyArray<Comparison> }) {
  const { bars, zero } = leaningBars(rows.map(({ value }) => value))
  return (
    <ul className="grid grid-cols-1 gap-[5px]">
      {rows.map(({ label, value }, i) => {
        const way = wayOf(value)
        return (
          <li
            className={cn(
              'grid h-4 grid-cols-[92px_minmax(0,1fr)_52px] items-center gap-2',
              i === 0 ? 'font-semibold' : 'text-quiet',
            )}
            key={label}
          >
            <span className="truncate">{label}</span>
            <span
              aria-hidden
              className={cn('relative block', i === 0 ? 'h-3.5' : 'h-2')}
            >
              <i
                className={cn(
                  'peek-slide absolute inset-y-0 rounded-[3px]',
                  i > 0 || way === 'flat'
                    ? 'bg-key'
                    : way === 'up'
                      ? 'bg-up'
                      : 'bg-down',
                )}
                style={{
                  left: `${bars[i].left}%`,
                  width: `${bars[i].width}%`,
                }}
              />
              {zero > 0 && zero < 100 && (
                <i
                  className="absolute -inset-y-[3px] w-px bg-key"
                  style={{ left: `${zero}%` }}
                />
              )}
            </span>
            <b
              className={cn(
                'text-right font-mono text-[0.96em] leading-none font-medium tracking-[-0.02em] tabular-nums',
                moveTone(value),
              )}
            >
              {moveText(value)}
            </b>
          </li>
        )
      })}
    </ul>
  )
}

// ── What you need to act on it ───────────────────────────────────────

export function Well({
  children,
  note,
  title,
}: {
  children: ReactNode
  note?: ReactNode
  title: string
}) {
  return (
    <section className="mt-2 rounded-[12px] bg-well px-3 py-[11px]">
      <h5 className="mb-[9px] flex items-baseline justify-between gap-2">
        <span className="min-w-0 truncate font-display text-[1.08em] leading-[1.1] font-semibold tracking-[-0.02em]">
          {title}
        </span>
        {note && (
          <span className="shrink-0 text-[0.92em] leading-none text-quiet">
            {note}
          </span>
        )}
      </h5>
      <div className="grid grid-cols-1 gap-2.5">{children}</div>
    </section>
  )
}

/** The two ends of a bar, under it. */
export function Ends({ left, right }: { left: ReactNode; right: ReactNode }) {
  return (
    <p className="mt-1.5 flex justify-between gap-2 text-[0.92em] leading-[1.1] text-quiet tabular-nums">
      <span>{left}</span>
      <span>{right}</span>
    </p>
  )
}

// ── Where a click goes ───────────────────────────────────────────────

/** An exchange by its mark. A plain tile where its connector ships none. */
export function VenueMark({
  className,
  icon,
  market,
}: {
  className?: string
  /** Its picture, where it is not a market of its own. */
  icon?: string
  market: string
}) {
  const { markets } = useAvailableMarkets()
  const url = icon ?? markets.find((option) => option.value === market)?.iconUrl
  return url ? (
    <img
      alt=""
      className={cn('size-[18px] shrink-0 rounded-[5px]', className)}
      src={url}
    />
  ) : (
    <i
      aria-hidden
      className={cn('size-[18px] rounded-[5px] bg-key', className)}
    />
  )
}

export function useVenueName(): (market: string) => string {
  const { markets } = useAvailableMarkets()
  return (market) =>
    markets.find((option) => option.value === market)?.label ?? market
}

export function Foot({
  icon,
  market,
  name,
  watch,
}: {
  icon?: string
  market: string
  /** Where the venue goes by another name than its connector. */
  name?: string
  /** What W puts on the watchlist. */
  watch?: InstrumentRef
}) {
  const nameOf = useVenueName()
  return (
    <footer className="mt-[11px] flex items-center justify-between gap-3">
      <span className="flex min-w-0 items-center gap-[5px] truncate text-quiet">
        <Trans
          components={{
            venue: (
              <span className="flex min-w-0 items-center gap-[5px] font-medium text-foreground" />
            ),
            mark: <VenueMark icon={icon} market={market} />,
          }}
          i18nKey="movers.preview.opensOn"
          values={{ venue: name ?? nameOf(market) }}
        />
      </span>
      {watch && <WatchKey target={watch} />}
    </footer>
  )
}

function WatchKey({ target }: { target: InstrumentRef }) {
  const { t } = useTranslation()
  const { toggle, watched } = useWatchKey(target)
  const ref = useRef<HTMLSpanElement>(null)
  return (
    <span ref={ref} className="flex shrink-0 items-center gap-2">
      <CardKey letter="W" onPress={() => ref.current && toggle(ref.current)} />
      <span
        className={cn('font-medium', watched ? 'text-caution' : 'text-quiet')}
      >
        {t(watched ? 'movers.preview.watching' : 'movers.preview.watch')}
      </span>
    </span>
  )
}
