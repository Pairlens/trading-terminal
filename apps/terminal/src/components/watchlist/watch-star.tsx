// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The star of a pair: filled while a list has it, and where the menu of lists
 * hangs from.
 */
import { useRef } from 'react'
import { Star } from 'lucide-react'
import { cn } from '@pairlens/ui'
import type { InstrumentRef } from '@pairlens/shared/market-ref'

import { useWatchlistsStore } from '@/stores/watchlists-store'

export function WatchStar({
  target,
  watched,
  label,
  className,
}: {
  target: InstrumentRef
  watched: boolean
  label: string
  className: string
}) {
  const ref = useRef<HTMLButtonElement>(null)
  const open = useWatchlistsStore(
    ({ menu }) => menu !== null && menu.anchor === ref.current,
  )
  // A press takes the focus with it, which closes the menu before the click is
  // there. Asked only then, the click would open it again.
  const wasOpen = useRef(false)
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      aria-pressed={watched}
      aria-haspopup="dialog"
      aria-expanded={open}
      data-popup-open={open || undefined}
      className={className}
      onPointerDown={() => {
        wasOpen.current = open
      }}
      onClick={(event) => {
        // A row of a table is a link around it.
        event.preventDefault()
        event.stopPropagation()
        const { closeWatchMenu, openWatchMenu } = useWatchlistsStore.getState()
        // Enter and Space are a click without a pointer.
        const pressedOpen = event.detail > 0 && wasOpen.current
        if (open || pressedOpen) closeWatchMenu()
        else openWatchMenu(target, event.currentTarget)
      }}
    >
      <StarMark on={watched} />
    </button>
  )
}

/** The outline, and the full one that lands on it. */
export function StarMark({
  on,
  className,
}: {
  on: boolean
  className?: string
}) {
  return (
    <span
      aria-hidden
      data-on={on || undefined}
      className={cn('watch-star', className)}
    >
      <Star />
      <Star />
    </span>
  )
}
