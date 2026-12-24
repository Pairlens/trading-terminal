// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The pieces the on-chain panes draw the same way: a stat cell, a share bar,
 * an impact bar, and the surface a pane shows when the thing it describes has
 * no source yet.
 *
 * That last one is the reason this file exists rather than each pane rolling
 * its own. Six of the thirteen DEX panes are waiting on a data source (LP
 * positions, bridging), and "waiting" has to look like a deliberate state
 * rather than a broken pane: the same icon, the same two sentences, and a line
 * naming exactly what it WOULD read once the source lands.
 */
import { cn } from '@pairlens/ui/lib/utils'
import type { LucideIcon } from 'lucide-react'

import { TrackBar } from '@/components/panes/figures'
import { PaneHeaderMetric } from '@/components/layout/pane-header-slot'

/** A number and its label. `sub` carries the qualifier under the value. */
export function StatCell({
  label,
  value,
  sub,
  subTone = 'muted',
  className,
}: {
  label: string
  value: string
  sub?: string | null
  subTone?: 'muted' | 'up' | 'down' | 'caution'
  className?: string
}) {
  return (
    // No horizontal padding: the cell sits in a grid that separates its
    // neighbours with a gap, and the column's own inset already holds it off
    // the pane edge.
    <div className={cn('min-w-0 py-1.5', className)}>
      <p className="truncate text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 truncate font-display text-[19px] leading-none font-semibold tracking-[-0.035em] tabular-nums">
        {value}
      </p>
      {sub ? (
        <p
          className={cn(
            'mt-1 line-clamp-2 text-xs leading-snug text-pretty tabular-nums',
            subTone === 'up' && 'text-up',
            subTone === 'down' && 'text-down',
            subTone === 'caution' && 'text-caution',
            subTone === 'muted' && 'text-muted-foreground',
          )}
        >
          {sub}
        </p>
      ) : null}
    </div>
  )
}

/** A share of a whole, drawn as a bar. Iris is the on-chain colour. */
export function ShareBar({
  fraction,
  tone = 'accent',
}: {
  fraction: number
  tone?: 'accent' | 'up' | 'down' | 'caution' | 'muted'
}) {
  return (
    <TrackBar
      className="w-full"
      fill={BAR_FILL[tone]}
      percent={fraction * 100}
    />
  )
}

const BAR_FILL = {
  accent: 'bg-field-iris',
  up: 'bg-up',
  down: 'bg-down',
  caution: 'bg-caution',
  muted: 'bg-foreground/45',
} as const

/**
 * A pane whose subject exists but whose data source does not.
 *
 * Distinct from `PaneEmpty` on purpose: empty means "nothing matched", this
 * means "nothing can answer yet". `reads` is the sentence that keeps it from
 * reading as a bug — the wallet, pool or chain the pane would use the moment a
 * source is connected.
 */
export function PaneAwaitingSource({
  icon: Icon,
  title,
  body,
  reads,
}: {
  icon: LucideIcon
  title: string
  body: string
  reads?: string | null
}) {
  return (
    <div className="flex h-full flex-col items-center justify-center px-6 text-center">
      <Icon className="mb-3 size-7 text-muted-foreground/40" />
      <p className="text-sm font-medium">{title}</p>
      <p className="mt-1 max-w-xs text-xs leading-relaxed text-muted-foreground">
        {body}
      </p>
      {reads ? (
        <p className="mt-3 max-w-xs rounded-chip bg-well px-3 py-2 font-mono text-xs leading-relaxed text-muted-foreground">
          {reads}
        </p>
      ) : null}
    </div>
  )
}

/**
 * A DEX pane's qualifier and its controls. No title, and no rule under it.
 *
 * The board's own pane header already names the pane, so what is left is the
 * line that qualified it (the chain, the pool, the wallet), and that goes into
 * that header's trailing slot rather than costing the pane a row. `subtitle` is
 * a node rather than a string because several panes put a signed figure or a
 * count beside the qualifier and colour it.
 *
 * `children` is for CONTROLS only. The slot renders nothing on a tabbed or
 * compact pane, so anything a reader has to click stays here, as a compact row.
 */
export function DexPaneHeader({
  subtitle,
  children,
}: {
  subtitle?: React.ReactNode
  children?: React.ReactNode
}) {
  return (
    <>
      {subtitle ? <PaneHeaderMetric>{subtitle}</PaneHeaderMetric> : null}
      {children ? (
        <div className="flex shrink-0 items-center justify-end gap-1 pb-1.5">
          {children}
        </div>
      ) : null}
    </>
  )
}
