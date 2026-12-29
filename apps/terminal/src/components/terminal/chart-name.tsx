// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * One name on the chart: a dot in the colour of its line, what it is, and what
 * it says. Solid in that colour while it is set up or only tried on.
 */
import { X } from 'lucide-react'
import { cn } from '@pairlens/ui'
import type { CSSProperties } from 'react'

type Press = { label: string; run: () => void }

export function ChartName({
  label,
  color,
  value,
  style,
  solid = false,
  anchorRef,
  open,
  remove,
  removeByFinger = false,
}: {
  label: string
  color: string
  value: string
  style?: CSSProperties
  solid?: boolean
  anchorRef?: (node: HTMLElement | null) => void
  open?: Press
  remove?: Press
  /** Shown without a pointer over it, where a finger has no other way. */
  removeByFinger?: boolean
}) {
  const face = (
    <>
      <span
        className="size-[9px] shrink-0 rounded-full"
        style={{ backgroundColor: solid ? 'var(--ink)' : color }}
      />
      <span className="max-w-48 truncate">{label}</span>
      <span
        className={cn(
          'font-mono text-[11.5px] tabular-nums',
          solid ? 'text-ink' : 'text-muted-foreground',
        )}
      >
        {value}
      </span>
    </>
  )
  const box =
    'flex h-6 items-center gap-1.5 rounded-pick px-1.5 text-[12.5px] font-medium whitespace-nowrap pointer-coarse:h-7 pointer-coarse:px-2 pointer-coarse:text-[13px]'

  return (
    <span
      ref={anchorRef}
      style={{ ...style, ...(solid ? { backgroundColor: color } : {}) }}
      className={cn(
        'group/name pointer-events-auto flex h-6 items-center rounded-pick pointer-coarse:h-7',
        solid
          ? 'text-ink'
          : 'bg-card/82 text-foreground hover:bg-raised focus-within:bg-raised',
      )}
    >
      {open ? (
        <button
          type="button"
          className={cn(
            box,
            'cursor-pointer focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden',
          )}
          aria-expanded={solid}
          aria-label={open.label}
          onClick={(event) => {
            event.stopPropagation()
            open.run()
          }}
        >
          {face}
        </button>
      ) : (
        <span className={box}>{face}</span>
      )}
      {remove ? (
        <button
          type="button"
          className={cn(
            'hidden h-6 w-[22px] cursor-pointer items-center justify-center rounded-pick opacity-70 group-focus-within/name:flex group-hover/name:flex hover:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden',
            removeByFinger && 'pointer-coarse:flex pointer-coarse:size-7',
          )}
          aria-label={remove.label}
          onClick={(event) => {
            event.stopPropagation()
            remove.run()
          }}
        >
          <X className="size-3" />
        </button>
      ) : null}
    </span>
  )
}
