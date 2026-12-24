// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A number you drag. Grab it anywhere and it moves by its own steps; press it
 * without moving to type instead; or use the arrow keys.
 *
 * The hook is the hand: what the number looks like is up to whoever draws it.
 */
import { useRef, useState } from 'react'

import type {
  ChangeEvent,
  FocusEvent,
  KeyboardEvent,
  PointerEvent,
} from 'react'
import { stepKnob } from '@/lib/indicators/script-knobs'

/** How far the hand travels for one step. */
export const PIXELS_PER_STEP = 7

export type ScrubOptions = {
  label: string
  value: number
  /** As it reads, which is also what typing starts from. */
  text: string
  /** What was typed as a value, or null when it is none. */
  read: (typed: string) => number | null
  kind?: 'int' | 'float'
  min?: number
  max?: number
  step?: number
  /** The limits are how far dragging goes, not what the value may be. */
  soft?: boolean
  /** The least that may be typed, when that is less than dragging gives. */
  typedMin?: number
  /** Nothing to drag: the value comes from somewhere else. */
  fixed?: boolean
  /** Screen pixels per step, or how to measure them when the drag starts. */
  pixels?: number | ((element: HTMLElement) => number)
  /** Which way is more. */
  axis?: 'x' | 'y'
  /** Once, right before the first change of a drag, a key or a typed value. */
  onStart?: () => void
  /** `held` while the hand is still on it: a key or a typed value is final. */
  onChange: (value: number, held: boolean) => void
  /** Once, when the hand lets go after changing it. */
  onDragged?: (value: number) => void
}

type Grab = {
  at: number
  value: number
  pixels: number
  moved: boolean
  last: number
}

const KEYS: Partial<Record<string, number>> = {
  ArrowRight: 1,
  ArrowUp: 1,
  ArrowLeft: -1,
  ArrowDown: -1,
  PageUp: 10,
  PageDown: -10,
}

export function useScrub<TElement extends HTMLElement = HTMLDivElement>({
  label,
  value,
  text,
  read,
  kind = 'float',
  min,
  max,
  step,
  soft = false,
  typedMin = min,
  fixed = false,
  pixels = PIXELS_PER_STEP,
  axis = 'x',
  onStart,
  onChange,
  onDragged,
}: ScrubOptions) {
  const [typed, setTyped] = useState<string | null>(null)
  const grab = useRef<Grab | null>(null)
  const element = useRef<TElement>(null)
  const knob = { kind, min, max, step }

  const place = (event: PointerEvent) =>
    axis === 'x' ? event.clientX : -event.clientY

  const down = (event: PointerEvent<TElement>) => {
    if (fixed || typed !== null || event.button !== 0) return
    const { currentTarget } = event
    currentTarget.setPointerCapture(event.pointerId)
    grab.current = {
      at: place(event),
      value,
      pixels: typeof pixels === 'number' ? pixels : pixels(currentTarget),
      moved: false,
      last: value,
    }
  }
  const move = (event: PointerEvent<TElement>) => {
    const held = grab.current
    if (!held) return
    const steps = Math.round((place(event) - held.at) / held.pixels)
    if (!held.moved && steps === 0) return
    if (!held.moved) onStart?.()
    held.moved = true
    // A value typed past the end keeps its place as the end of this drag.
    const reach = {
      ...knob,
      max: max === undefined ? undefined : Math.max(max, held.value),
    }
    const next = stepKnob(
      reach,
      held.value,
      event.shiftKey ? steps * 10 : steps,
    )
    held.last = next
    if (next !== value) onChange(next, true)
  }
  const up = () => {
    const held = grab.current
    grab.current = null
    if (!held) return
    if (held.moved) onDragged?.(held.last)
    else setTyped(text)
  }
  const set = (next: number) => {
    if (next === value) return
    onStart?.()
    onChange(next, false)
  }
  const keyDown = (event: KeyboardEvent<TElement>) => {
    if (fixed || typed !== null) return
    const steps = KEYS[event.key]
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
        Math.max(typedMin ?? -Infinity, next),
      )
      set(kind === 'int' ? Math.round(inside) : inside)
    }
    if (back) requestAnimationFrame(() => element.current?.focus())
  }

  return {
    typing: typed !== null,
    /** For the element that is the number. */
    handle: {
      ref: element,
      role: 'slider',
      tabIndex: fixed || typed !== null ? -1 : 0,
      'aria-label': label,
      'aria-valuenow': value,
      'aria-valuetext': text,
      'aria-valuemin': min ?? Math.min(0, value),
      'aria-valuemax': max ?? Math.max((value || 1) * 4, value),
      'aria-disabled': fixed || undefined,
      onPointerDown: down,
      onPointerMove: move,
      onPointerUp: up,
      onPointerCancel: () => {
        grab.current = null
      },
      onKeyDown: keyDown,
    },
    /** For the field that takes its place while typing. */
    field: {
      autoFocus: true,
      'aria-label': label,
      autoComplete: 'off',
      inputMode: 'decimal',
      value: typed ?? '',
      onFocus: (event: FocusEvent<HTMLInputElement>) =>
        event.currentTarget.select(),
      onChange: (event: ChangeEvent<HTMLInputElement>) =>
        setTyped(event.target.value),
      onBlur: () => finish(true, false),
      onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => {
        event.stopPropagation()
        if (event.key === 'Enter') finish(true, true)
        else if (event.key === 'Escape') finish(false, true)
      },
    },
  } as const
}
