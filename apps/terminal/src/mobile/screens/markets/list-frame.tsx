// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** The frame of a list of markets: its name, how many, and what narrows it. */
import { useCallback } from 'react'

import { useMobileActions, useMobileFocus } from '../../mobile-focus-context'
import { FilterField } from '../../primitives/filter-field'
import { FullScreenOverlay } from '../../primitives/full-screen-overlay'
import { SWING_ROW_HEIGHT } from '../../primitives/swing-row'
import type { ReactNode, Ref } from 'react'
import type { InstrumentClass } from '@pairlens/shared/market-ref'
import { haptic } from '@/lib/haptics'

export function ListFrame({
  title,
  count,
  filter,
  onFilter,
  filterLabel,
  picks,
  tip,
  scrollRef,
  sheet,
  onClose,
  onCloseSheet,
  children,
}: {
  title: string
  count?: string
  filter: string
  onFilter: (value: string) => void
  filterLabel: string
  /** A row that picks a chain or a stage. */
  picks?: ReactNode
  /** One line on what else the list can do. */
  tip?: ReactNode
  scrollRef?: Ref<HTMLDivElement>
  /** What opens over the list, from the bottom of the phone. */
  sheet?: ReactNode
  onClose: () => void
  /** Given while the sheet is open: the way back closes it first. */
  onCloseSheet?: () => void
  children: ReactNode
}) {
  return (
    <FullScreenOverlay
      actions={count}
      onBack={onClose}
      onBackInside={onCloseSheet}
      title={title}
    >
      <div className="-mb-6 flex h-[calc(100%+24px)] flex-col">
        <div
          className="pl-list-top shrink-0"
          inert={onCloseSheet !== undefined || undefined}
        >
          <div className="px-4 pt-1 pb-2">
            <FilterField
              capitals
              label={filterLabel}
              onChange={onFilter}
              value={filter}
            />
          </div>
          {picks ? <div className="pb-1.5">{picks}</div> : null}
          {tip}
        </div>
        <div
          className="pl-list-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4"
          data-markets-rows
          ref={scrollRef}
        >
          {children}
        </div>
      </div>
      {sheet}
    </FullScreenOverlay>
  )
}

/** Put a market on the chart and get out of the way. */
export function useOpenOnChart(): (
  market: string,
  pair: string,
  cls: InstrumentClass,
) => void {
  const { focusedVenue } = useMobileFocus()
  const { setFocusedPair, setFocusedVenue, closeOverlays, dismissPanel } =
    useMobileActions()
  return useCallback(
    (market, pair, cls) => {
      haptic('selection')
      if (market !== focusedVenue) setFocusedVenue(market)
      setFocusedPair(pair, cls)
      // The whole stack and the tab under it: the point of the tap was the
      // chart.
      closeOverlays()
      dismissPanel()
    },
    [
      focusedVenue,
      setFocusedVenue,
      setFocusedPair,
      closeOverlays,
      dismissPanel,
    ],
  )
}

export function ListSkeleton({ label }: { label?: string }) {
  return (
    <div aria-busy>
      {label ? (
        <span className="sr-only" role="status">
          {label}
        </span>
      ) : null}
      {[0, 1, 2, 3, 4, 5, 6, 7].map((row) => (
        <div
          aria-hidden
          className="flex animate-pulse items-center gap-3 motion-reduce:animate-none"
          key={row}
          style={{ height: SWING_ROW_HEIGHT, animationDelay: `${row * 70}ms` }}
        >
          <span className="size-9 shrink-0 rounded-full bg-well" />
          <span className="flex min-w-0 flex-1 flex-col gap-2">
            <span className="h-3.5 w-24 rounded-[5px] bg-well" />
            <span className="h-3 w-16 rounded-[5px] bg-well" />
          </span>
          <span className="h-[30px] w-[118px] shrink-0 rounded-[9px] bg-card" />
        </div>
      ))}
    </div>
  )
}
