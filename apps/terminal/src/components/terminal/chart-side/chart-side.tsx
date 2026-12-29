// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The place beside the chart where something can be picked for it. One stands
 * there at a time: indicators, or pairs to compare it with.
 */
import { useEffect, useState } from 'react'
import { Search, X } from 'lucide-react'
import { Kbd } from '@pairlens/ui/components/ui/kbd'
import type { KeyboardEvent, ReactNode, RefObject } from 'react'

/** Matches the slide in `chart-side.css`. */
const SLIDE_MS = 300

/** Slides open and shut. What is in it leaves once it is shut. */
export function ChartSide({
  open,
  slim = false,
  phone = false,
  children,
}: {
  open: boolean
  /** One list, without kinds of things beside it. */
  slim?: boolean
  phone?: boolean
  children: ReactNode
}) {
  const [present, setPresent] = useState(open)
  if (open && !present) setPresent(true)

  useEffect(() => {
    if (open || !present) return
    const timer = setTimeout(() => setPresent(false), SLIDE_MS)
    return () => clearTimeout(timer)
  }, [open, present])

  return (
    <div
      className="chart-side"
      data-open={open || undefined}
      data-slim={slim || undefined}
      data-phone={phone || undefined}
    >
      {present ? children : null}
    </div>
  )
}

export function ChartSidePanel({
  label,
  open,
  onKeyDown,
  children,
}: {
  label: string
  open: boolean
  onKeyDown: (event: KeyboardEvent) => void
  children: ReactNode
}) {
  return (
    <section
      aria-label={label}
      className="chart-side-panel"
      onKeyDown={onKeyDown}
      // The pane takes the focus on every press, for the chart's plain keys.
      // In here the letters belong to the search.
      onPointerDown={(event) => event.stopPropagation()}
      inert={!open}
    >
      {children}
    </section>
  )
}

/** The line on top: what is looked for, and the way out. */
export function ChartSideSearch({
  inputRef,
  value,
  onChange,
  placeholder,
  closeLabel,
  onClose,
  phone = false,
}: {
  inputRef: RefObject<HTMLInputElement | null>
  value: string
  onChange: (value: string) => void
  placeholder: string
  closeLabel: string
  onClose: () => void
  phone?: boolean
}) {
  return (
    <header className="flex h-[50px] flex-none items-center gap-[9px] pr-2.5 pl-3.5 text-muted-foreground">
      <Search className="size-[17px] shrink-0" />
      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        autoComplete="off"
        spellCheck={false}
        className="h-11 min-w-0 flex-1 bg-transparent font-display text-[20px] font-semibold tracking-[-0.035em] text-foreground outline-none placeholder:text-muted-foreground"
      />
      <button
        type="button"
        aria-label={closeLabel}
        className="flex cursor-pointer rounded-pick py-1.5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
        onClick={onClose}
      >
        {phone ? <X className="size-[21px]" /> : <Kbd>Esc</Kbd>}
      </button>
    </header>
  )
}
