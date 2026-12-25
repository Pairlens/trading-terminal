// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Holds a launchpad column still for as long as somebody is reading it, with
 * the pointer or the keyboard. See `lib/memecoins/held-rows.ts` for why.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import type { RefObject } from 'react'
import type { LaunchpadToken } from '@pairlens/shared/instrument-types'

import { coinKey } from '@/lib/memecoins/coin-key'
import { holdRows } from '@/lib/memecoins/held-rows'

/**
 * A pointer or a focus that has not moved for this long was left there.
 * Watching the mints go by is a way of using this board too, and a list that
 * somebody forgot their mouse on must not stop for the afternoon.
 */
const LEFT_THERE_MS = 45_000
/** As long as a row takes to open up. */
const ARRIVE_MS = 450
/** More than this at once is a new list, not arrivals. */
const MOST_ARRIVALS = 8

const NOBODY: ReadonlySet<string> = new Set()

type Hold = {
  rows: ReadonlyArray<LaunchpadToken>
  /** The order and the filters they were held under. */
  arrangement: unknown
}

export function useHeldRows(
  /** What the feed says, in the column's own order. */
  now: Array<LaunchpadToken>,
  list: RefObject<HTMLElement | null>,
  /** Whatever `now` is arranged by. A new one is not held back. */
  arrangement: unknown,
): {
  rows: Array<LaunchpadToken>
  waiting: number
  /** The ones that were waiting and are coming in right now. */
  arriving: ReadonlySet<string>
} {
  const [hold, setHold] = useState<Hold | null>(null)
  const [arriving, setArriving] = useState(NOBODY)
  const latest = useRef({ now, arrangement })
  latest.current = { now, arrangement }

  useEffect(() => {
    const element = list.current
    if (!element) return
    let held: Hold | null = null
    let pointer = false
    let keyboard = false
    let left = 0

    const grab = () => {
      const { now: rows, arrangement: by } = latest.current
      if (held || rows.length === 0) return
      held = { rows, arrangement: by }
      setHold(held)
    }
    const stay = () => {
      grab()
      window.clearTimeout(left)
      left = window.setTimeout(release, LEFT_THERE_MS)
    }
    const release = () => {
      window.clearTimeout(left)
      if (!held) return
      const here = new Set(held.rows.map(coinKey))
      const waited = latest.current.now
        .map(coinKey)
        .filter((key) => !here.has(key))
      held = null
      setHold(null)
      if (waited.length > 0 && waited.length <= MOST_ARRIVALS) {
        setArriving(new Set(waited))
      }
    }

    const onMove = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return
      pointer = true
      stay()
    }
    const onLeave = () => {
      pointer = false
      if (!keyboard) release()
    }
    const onFocus = (event: FocusEvent) => {
      if (!(event.target as Element).matches(':focus-visible')) return
      keyboard = true
      stay()
    }
    const onBlur = (event: FocusEvent) => {
      if (element.contains(event.relatedTarget as Node | null)) return
      keyboard = false
      if (!pointer) release()
    }

    element.addEventListener('pointermove', onMove)
    element.addEventListener('pointerleave', onLeave)
    element.addEventListener('focusin', onFocus)
    element.addEventListener('focusout', onBlur)
    return () => {
      window.clearTimeout(left)
      element.removeEventListener('pointermove', onMove)
      element.removeEventListener('pointerleave', onLeave)
      element.removeEventListener('focusin', onFocus)
      element.removeEventListener('focusout', onBlur)
    }
  }, [list])

  useEffect(() => {
    if (arriving.size === 0) return
    const timer = setTimeout(() => setArriving(NOBODY), ARRIVE_MS)
    return () => clearTimeout(timer)
  }, [arriving])

  const { rows, waiting } = useMemo(
    () =>
      hold && hold.arrangement === arrangement
        ? holdRows(hold.rows, now)
        : { rows: now, waiting: 0 },
    [hold, now, arrangement],
  )
  return { rows, waiting, arriving }
}
