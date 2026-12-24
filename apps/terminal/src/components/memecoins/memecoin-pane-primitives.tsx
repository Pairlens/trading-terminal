// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The vocabulary the memecoin panes share.
 *
 * Two things here do real work beyond saving keystrokes. `CurveBar` is the
 * only place a bonding-curve percentage is drawn, so the rule that an
 * UNKNOWN progress renders as a dash rather than an empty bar is enforced
 * once — an empty bar is a claim that a token has not moved, and that claim
 * would be wrong for every launchpad we hold no curve for. And `FlowBar` is
 * the only place buys are put against sells, so the two panes that show flow
 * cannot end up disagreeing about which side is which colour.
 */

import { cn } from '@pairlens/ui/lib/utils'
import type { LucideIcon } from 'lucide-react'

import type { LaunchpadFlow } from '@pairlens/shared/instrument-types'
import { IdentityMark } from '@/components/identity-mark'

/**
 * Time since a timestamp, in the shortest form that is still true.
 *
 * Seconds matter here in a way they do not anywhere else in the terminal: the
 * difference between a token minted forty seconds ago and one minted four
 * minutes ago is the whole trade.
 */
export function formatAge(iso: string | null, now: number): string {
  if (!iso) return '·'
  const ms = now - Date.parse(iso)
  if (!Number.isFinite(ms) || ms < 0) return '·'
  const s = Math.floor(ms / 1000)
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h`
  return `${Math.floor(h / 24)}d`
}

/**
 * A memecoin market cap, which spans nine orders of magnitude on one board.
 *
 * $2.6k on a fresh mint and $14.6B on DOGE are rows in the same layout, so
 * everything is compacted and nothing carries decimals it has not earned.
 */
export function formatMcap(value: number | null): string {
  if (value === null || !Number.isFinite(value) || value <= 0) return '·'
  if (value >= 1e9) return `$${(value / 1e9).toFixed(2)}B`
  if (value >= 1e7) return `$${(value / 1e6).toFixed(1)}M`
  if (value >= 1e6) return `$${(value / 1e6).toFixed(2)}M`
  if (value >= 1e3) return `$${(value / 1e3).toFixed(1)}k`
  return `$${Math.round(value)}`
}

export function formatCount(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '·'
  if (value >= 1e6) return `${(value / 1e6).toFixed(1)}M`
  if (value >= 1e3) return `${(value / 1e3).toFixed(1)}k`
  return String(Math.round(value))
}

/**
 * A trade count in at most four characters.
 *
 * `formatCount` is the general one and it is one character too wide here:
 * 123.4k inside a fixed-width bar either clips or pushes its neighbour, and
 * both numbers in that bar have to fit at every magnitude a launch reaches in
 * its first hour. The precision that gets dropped is precision nobody reads —
 * 123k against 118k is the same glance as 123.4k against 118.2k.
 */
export function formatFlowCount(value: number): string {
  if (!Number.isFinite(value) || value < 0) return '·'
  if (value < 1e3) return String(Math.round(value))
  if (value < 1e4) return `${(value / 1e3).toFixed(1)}k`
  if (value < 1e6) return `${Math.round(value / 1e3)}k`
  if (value < 1e7) return `${(value / 1e6).toFixed(1)}M`
  return `${Math.round(value / 1e6)}M`
}

/** The height and size of the number Token Stats leads with. */
export const STATS_LEAD = 'h-[1em] text-[clamp(34px,16cqi,56px)]'

/**
 * One label-and-value line, for the two panes that are a list of figures
 * rather than a table. The board's third surface is not used here.
 *
 * Lives beside the bars rather than in the pane that draws it because the
 * loading skeleton has to draw the identical line with a ghost where the value
 * goes, and two definitions of one row is exactly how a skeleton starts
 * lying about the layout it is standing in for.
 */
export function StatLine({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <div className="flex min-h-[26px] items-center justify-between gap-3 text-[13px]">
      <span className="truncate text-muted-foreground">{label}</span>
      <span className="shrink-0 font-mono text-[12.5px] font-medium tabular-nums">
        {children}
      </span>
    </div>
  )
}

/** A signed percentage with its own colour. Null renders as a dash. */
export function ChangeCell({
  percent,
  className,
}: {
  percent: number | null
  className?: string
}) {
  if (percent === null || !Number.isFinite(percent)) {
    return <span className={cn('text-muted-foreground', className)}>·</span>
  }
  const up = percent >= 0
  return (
    <span className={cn(up ? 'text-up' : 'text-down', className)}>
      {up ? '+' : ''}
      {percent >= 100 || percent <= -100
        ? percent.toFixed(0)
        : percent.toFixed(1)}
      %
    </span>
  )
}

/**
 * One window of the flow pane: its label, the move, the money, and buys
 * against sells with the bar taking whatever room is left.
 *
 * The loading table draws the same row with ghosts in it, so the columns are
 * where they will be before the first number lands.
 */
export function FlowRow({
  label,
  change,
  volume,
  buys,
  sells,
  bar,
}: {
  label: string
  change: React.ReactNode
  volume: React.ReactNode
  buys: React.ReactNode
  sells: React.ReactNode
  bar: React.ReactNode
}) {
  return (
    <tr>
      <td className="pr-3">{label}</td>
      <td className="pr-3 text-right">{change}</td>
      <td className="pr-4 text-right">{volume}</td>
      <td className="w-full min-w-24">
        <span className="flex items-center gap-2">
          <span className="w-[30px] shrink-0 text-right text-up">{buys}</span>
          <span className="min-w-0 flex-1">{bar}</span>
          <span className="w-[30px] shrink-0 text-down">{sells}</span>
        </span>
      </td>
    </tr>
  )
}

/** Both bars of a pair together, in pixels. The gap between them is extra. */
const PAIR_WIDTH = 46

/**
 * Buys against sells on a launchpad row: two bars that share one length.
 *
 * No fixed columns: a row is read on its own here, and a mint thirty seconds
 * old has two trades, whose bars should stand next to their numbers.
 */
export function FlowPair({ flow }: { flow: LaunchpadFlow | undefined }) {
  const total = flow ? flow.buys + flow.sells : 0
  if (!flow || total === 0) return null
  const bar = (count: number) => Math.max(3, (count / total) * PAIR_WIDTH)
  return (
    <span
      className="flex items-center gap-[5px] font-mono text-[11.5px] leading-none font-medium"
      title={`${flow.buys} / ${flow.sells}`}
    >
      <span className="text-up">{formatFlowCount(flow.buys)}</span>
      <span
        className="h-[5px] rounded-[2px] bg-up"
        style={{ width: bar(flow.buys) }}
      />
      <span
        className="h-[5px] rounded-[2px] bg-down"
        style={{ width: bar(flow.sells) }}
      />
      <span className="text-down">{formatFlowCount(flow.sells)}</span>
    </span>
  )
}

/**
 * The token's mark.
 *
 * A thin wrapper over `IdentityMark`, kept so the board has one place that
 * decides what a memecoin is SEEDED on. That is the mint rather than the
 * ticker, and it matters here more than anywhere else in the terminal: six
 * tokens on one board can be called TIMBOTHY, and six identical chips would
 * undo the thing the chip is for.
 */
export function TokenMark({
  iconUrl,
  symbol,
  address,
  className,
}: {
  iconUrl: string | null
  symbol: string
  address?: string
  /** Size and type overrides; the board's two-line rows draw a 28px mark. */
  className?: string
}) {
  return (
    <IdentityMark
      name={symbol}
      seed={address}
      imageUrl={iconUrl}
      className={className}
    />
  )
}

/**
 * One social link on a row or in the lightbox. Its own anchor, never inside
 * the chart link: a row is one link to its chart, and a link inside a link is
 * not HTML.
 */
export function SocialLink({
  href,
  label,
  Icon,
  large = false,
}: {
  href: string
  label: string
  Icon: LucideIcon
  /** The lightbox's size: a 28px target with a 14px glyph. */
  large?: boolean
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title={label}
      aria-label={label}
      className={cn(
        'relative z-10 inline-flex shrink-0 items-center justify-center rounded-pick text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring',
        large ? 'size-9 bg-well hover:bg-raised' : 'size-3.5',
      )}
    >
      <Icon className={large ? 'size-4' : 'size-3'} aria-hidden />
    </a>
  )
}
