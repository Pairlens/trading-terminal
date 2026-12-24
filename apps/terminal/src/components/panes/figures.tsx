// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The figures a market panel is built from: one number that leads, a few that
 * support it, and a bar where a share is easier to see than to read.
 *
 * Sizes follow the panel, not the window: people put panels anywhere, and a
 * number that fills a 320px column has to fit a 220px one too.
 */
import { cn } from '@pairlens/ui'

/** The one number a panel is about. At most one per panel. */
export function LeadNumber({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <p
      className={cn(
        '-ml-[0.045em] truncate font-display text-[clamp(48px,27cqi,84px)] leading-[0.92] font-semibold tracking-[-0.05em]',
        className,
      )}
    >
      {children}
    </p>
  )
}

/** A supporting number, in the same face, a quarter of the size. */
export function Figure({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <span
      className={cn(
        'font-display text-[21px] leading-none font-semibold tracking-[-0.035em] tabular-nums',
        className,
      )}
    >
      {children}
    </span>
  )
}

/** What a figure is, or what it is compared with. */
export function Caption({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <span
      className={cn(
        'text-[12.5px] leading-snug text-muted-foreground',
        className,
      )}
    >
      {children}
    </span>
  )
}

/** One line of a list of facts: what it is on the left, the value on the right. */
export function StatRow({
  label,
  children,
  className,
}: {
  label: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        'flex min-h-7 items-center justify-between gap-3 text-[13px]',
        className,
      )}
    >
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 truncate text-right font-mono text-xs font-medium tabular-nums">
        {children}
      </span>
    </div>
  )
}

/** A share of a whole. The number beside it says the same thing in digits. */
export function TrackBar({
  percent,
  fill = 'bg-foreground',
  className,
}: {
  percent: number
  /** Money colours only for money; gold and ink for everything else. */
  fill?: string
  className?: string
}) {
  return (
    <span
      aria-hidden
      className={cn('block h-2 overflow-hidden rounded bg-raised', className)}
    >
      <span
        className={cn('fill-grow block h-full rounded', fill)}
        style={{ width: `${Math.min(100, Math.max(0, percent)).toFixed(1)}%` }}
      />
    </span>
  )
}

/** Two sides of one market in one bar: the up side fills, the down side is
 *  what is left. Give it words too, colour is not enough. */
export function SplitBar({
  upPercent,
  className,
  label,
}: {
  upPercent: number
  className?: string
  label?: string
}) {
  return (
    <span
      {...(label
        ? { role: 'img', 'aria-label': label }
        : { 'aria-hidden': true })}
      className={cn(
        'block h-[5px] overflow-hidden rounded-full bg-down',
        className,
      )}
    >
      <span
        className="fill-grow block h-full bg-up"
        style={{
          width: `${Math.min(100, Math.max(0, upPercent)).toFixed(1)}%`,
        }}
      />
    </span>
  )
}
