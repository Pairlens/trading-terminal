// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Where a pane puts the one number that belongs beside its name.
 *
 * The board's pane header is a single 20px row: title, then a spacer, then a
 * trailing metric, then the grip. The metric is the pane's — the book's tick
 * size, the tape's print count, the chart's venue and timeframe — so the
 * header offers a slot instead of guessing, and a pane that used to draw its
 * own strip of chrome for that one value now has somewhere to put it.
 *
 * It is a DOM portal, not a piece of state on the wrapper. A pane may put a
 * streaming value in here (spread, last print), and a `setHeaderNode` callback
 * would re-render the whole pane subtree on every tick to move a label. With
 * a portal, the node stays inside the pane's own render tree and the wrapper
 * never hears about it.
 */
import { createContext, useContext } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@pairlens/ui'
import type { HTMLAttributes, ReactNode } from 'react'

const PaneHeaderSlotContext = createContext<HTMLElement | null>(null)

export const PaneHeaderSlotProvider = PaneHeaderSlotContext.Provider

/**
 * Render `children` into this pane's header, right of the spacer.
 *
 * A tabbed cell lends its own row to whichever pane is on top, so stacking a
 * pane as a tab does not lose its metric. A compact pane (the risk strip) has
 * no header at all and this renders nothing: falling back to drawing it inline
 * would give one pane two different layouts depending on where it was dropped.
 */
export function PaneHeaderSlot({ children }: { children: ReactNode }) {
  const el = useContext(PaneHeaderSlotContext)
  if (!el) return null
  return createPortal(children, el)
}

/** The metric's own type style: small and quiet, never competing with the title. */
export function PaneHeaderMetric({ children }: { children: ReactNode }) {
  return (
    <PaneHeaderSlot>
      <span className="truncate text-[12px] text-muted-foreground tabular-nums">
        {children}
      </span>
    </PaneHeaderSlot>
  )
}

/**
 * The title itself, for a pane that has something better to say than its name.
 *
 * A pane the board lists as titling itself gets a row of its own on top, at
 * whatever height it needs, and the same row whether it stands alone, sits
 * behind a tab or is in your hand: what it says is never built twice.
 */
const PaneTitleSlotContext = createContext<PaneTitle>({
  el: null,
  grab: {},
  tabbed: false,
})

type PaneTitle = {
  el: HTMLElement | null
  /** What makes a node a handle for picking this pane up. */
  grab: HTMLAttributes<HTMLElement>
  /** Behind a tab, which already says the pane's name. */
  tabbed: boolean
}

export const PaneTitleSlotProvider = PaneTitleSlotContext.Provider

export function usePaneGrab(): HTMLAttributes<HTMLElement> {
  return useContext(PaneTitleSlotContext).grab
}

export function usePaneTabbed(): boolean {
  return useContext(PaneTitleSlotContext).tabbed
}

export function PaneTitleSlot({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  const { el } = useContext(PaneTitleSlotContext)
  const title = (
    <div className={cn('w-full min-w-0', className)}>{children}</div>
  )
  return el ? createPortal(title, el) : title
}
