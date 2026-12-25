// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * One quiet line that opens: what it did to get here, and where it looked.
 * They all sit between the question and the answer, so they all look the same
 * and none of them is a card.
 */
import { ChevronRight } from 'lucide-react'
import { cn } from '@pairlens/ui'

import type { ReactNode } from 'react'

export function DidLine({
  icon,
  large = false,
  open,
  onToggle,
  children,
}: {
  icon: ReactNode
  /** The icon keeps its own size: the assistant itself, while it works. */
  large?: boolean
  open: boolean
  /** Absent when there is nothing behind the line. */
  onToggle?: () => void
  children: ReactNode
}) {
  const inside = (
    <>
      <span
        className={cn(
          'flex shrink-0 items-center justify-center',
          !large && 'size-[15px] [&_svg]:size-[15px]',
        )}
      >
        {icon}
      </span>
      <span className="min-w-0 truncate">{children}</span>
    </>
  )
  if (!onToggle) return <div className="assistant-did px-1.5">{inside}</div>
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onToggle}
      className="assistant-did px-1.5"
    >
      {inside}
      <ChevronRight
        className={cn(
          'size-3.5 shrink-0 transition-transform duration-150',
          open && 'rotate-90',
        )}
      />
    </button>
  )
}
