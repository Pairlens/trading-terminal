// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A number you drag. The whole tile is the handle: grab it anywhere and the
 * number moves by its own steps. Press it to type instead, or use the arrow
 * keys.
 */
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'

import { PIXELS_PER_STEP } from './code-knobs'
import type { KeyboardEvent, PointerEvent } from 'react'
import { stepKnob } from '@/lib/indicators/script-knobs'

export const SCRUB_TILE =
  'relative block min-w-0 overflow-hidden rounded-[13px] bg-well px-3.5 pt-3 pb-[13px] text-left transition-colors outline-hidden focus-visible:ring-2 focus-visible:ring-foreground has-focus-visible:ring-2 has-focus-visible:ring-foreground'
export const SCRUB_NAME =
  'block truncate text-[12.5px] leading-tight text-muted-foreground'

export type ScrubTileProps = {
  label: string
  kind: 'int' | 'float'
  value: number
  min?: number
  max?: number
  step?: number
  /** The limits are how far dragging goes, not what the value may be. */
  soft?: boolean
  /** As it reads on the tile. */
  text: string
  /** What was typed as a value, or null when it is none. */
  read: (typed: string) => number | null
  small?: boolean
  /** The value is worked out by the script, so there is nothing to drag. */
  fixed?: boolean
  className?: string
  onChange: (value: number) => void
  /** Once, when the hand lets go after changing it. */
  onDragged?: () => void
}

export function ScrubTile({
  label,
  kind,
  value,
  min,
  max,
  step,
  soft = false,
  text,
  read,
  small = false,
  fixed = false,
  className,
  onChange,
  onDragged,
}: ScrubTileProps) {
  const { t } = useTranslation()
  const [typed, setTyped] = useState<string | null>(null)
  const grab = useRef<{ x: number; value: number; moved: boolean } | null>(null)
  const tile = useRef<HTMLDivElement>(null)
  const knob = { kind, min, max, step }

  // Where the bar ends. A script that names no limit gets one that leaves
  // room on both sides of where it stands.
  const low = min ?? Math.min(0, value)
  const high = Math.max(max ?? (value || 1) * 4, value)
  const share = high > low ? ((value - low) / (high - low)) * 100 : 0

  const set = (next: number) => {
    if (next !== value) onChange(next)
  }
  const down = (event: PointerEvent<HTMLDivElement>) => {
    if (fixed || typed !== null || event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    grab.current = { x: event.clientX, value, moved: false }
  }
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const held = grab.current
    if (!held) return
    const steps = Math.round((event.clientX - held.x) / PIXELS_PER_STEP)
    if (!held.moved && steps === 0) return
    held.moved = true
    // A value typed past the end keeps its place as the end of this drag.
    const reach = {
      ...knob,
      max: max === undefined ? undefined : Math.max(max, held.value),
    }
    set(stepKnob(reach, held.value, event.shiftKey ? steps * 10 : steps))
  }
  const up = () => {
    const held = grab.current
    grab.current = null
    if (!held) return
    if (held.moved) onDragged?.()
    else setTyped(text)
  }
  const keyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (fixed || typed !== null) return
    const steps = {
      ArrowRight: 1,
      ArrowUp: 1,
      ArrowLeft: -1,
      ArrowDown: -1,
      PageUp: 10,
      PageDown: -10,
    }[event.key]
    if (steps !== undefined) {
      event.preventDefault()
      set(stepKnob(knob, value, steps * (event.shiftKey ? 10 : 1)))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      setTyped(text)
    }
  }
  const finish = (keep: boolean, back: boolean) => {
    const next = keep && typed !== null ? read(typed) : null
    setTyped(null)
    if (next !== null) {
      const inside = Math.min(
        soft ? Infinity : (max ?? Infinity),
        Math.max(min ?? -Infinity, next),
      )
      set(kind === 'int' ? Math.round(inside) : inside)
    }
    if (back) requestAnimationFrame(() => tile.current?.focus())
  }

  const big = cn(
    'mt-[3px] block w-full truncate bg-transparent font-display font-bold tracking-[-0.055em] tabular-nums',
    small ? 'text-[28px]' : text.length > 6 ? 'text-[28px]' : 'text-[38px]',
  )
  return (
    <div
      ref={tile}
      role="slider"
      tabIndex={fixed || typed !== null ? -1 : 0}
      aria-label={label}
      aria-valuenow={value}
      aria-valuetext={text}
      aria-valuemin={low}
      aria-valuemax={high}
      aria-disabled={fixed || undefined}
      title={fixed ? undefined : t('indicatorsPage.dragToChange')}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={() => {
        grab.current = null
      }}
      onKeyDown={keyDown}
      className={cn(
        SCRUB_TILE,
        'touch-pan-y select-none',
        fixed ? 'cursor-default' : 'cursor-ew-resize hover:bg-raised',
        className,
      )}
    >
      <span className={SCRUB_NAME}>{label}</span>
      {typed === null ? (
        <b className={cn(big, 'leading-none')}>{text}</b>
      ) : (
        <input
          autoFocus
          aria-label={label}
          autoComplete="off"
          inputMode="decimal"
          value={typed}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => setTyped(event.target.value)}
          onBlur={() => finish(true, false)}
          onKeyDown={(event) => {
            event.stopPropagation()
            if (event.key === 'Enter') finish(true, true)
            else if (event.key === 'Escape') finish(false, true)
          }}
          className={cn(big, 'leading-none outline-hidden')}
        />
      )}
      <span className="mt-[9px] block h-[7px] overflow-hidden rounded-[4px] bg-key">
        <span
          className="block h-full rounded-[4px] bg-(--section-indicators)"
          style={{ width: `${Math.max(0, Math.min(100, share))}%` }}
        />
      </span>
    </div>
  )
}
