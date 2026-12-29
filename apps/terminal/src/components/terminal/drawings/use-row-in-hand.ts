// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Moving a row of the list of drawings. The one in the hand follows the
 * pointer, the others make room, and whoever draws hears where it would be.
 *
 * Plain DOM while it moves: React hears about it once, when it is let go.
 */
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { flushSync } from 'react-dom'
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react'

import { CANDLES_ROW, moveRow } from '@/lib/drawings/rows'
import { prefersReducedMotion } from '@/lib/motion/reduced-motion'

/** A press that moves less than this is a press. */
const SLACK_PX = 5
/** This near to an end, a long list goes along. */
const EDGE_PX = 24
const SCROLL_PX = 9
/** How far past the first and the last place it can be pulled. */
const GIVE_PX = 6
const SETTLE_MS = 190
const SETTLE_EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)'

type Hand = {
  id: string
  row: HTMLElement
  pointerId: number
  /** Where the press was, and where the pointer is now. */
  startY: number
  y: number
  startScroll: number
  from: number
  to: number
  rows: Array<HTMLElement>
  height: number
  isMoving: boolean
  frame: number
  letGo: () => void
}

const idOf = (row: HTMLElement): string => row.dataset.row ?? ''

export function useRowInHand({
  listRef,
  rows,
  onLook,
  onDrop,
}: {
  listRef: RefObject<HTMLElement | null>
  /** The ids, from the top of the list. */
  rows: ReadonlyArray<string>
  /** The order it would be, or null when nobody holds a row any more. */
  onLook: (rows: ReadonlyArray<string> | null) => void
  onDrop: (rows: ReadonlyArray<string>) => void
}): {
  onPointerDown: (event: ReactPointerEvent) => void
  isHolding: () => boolean
} {
  const hand = useRef<Hand | null>(null)
  /** Where each row was seen last, so that it moves on from there. */
  const seen = useRef(new Map<string, number>())
  const live = useRef({ rows, onLook, onDrop })
  live.current = { rows, onLook, onDrop }

  const rowsIn = useCallback(
    () => [
      ...(listRef.current?.querySelectorAll<HTMLElement>('[data-row]') ?? []),
    ],
    [listRef],
  )

  /** From where a row was to where it belongs. */
  const settle = useCallback(() => {
    const next = new Map<string, number>()
    const isStill = prefersReducedMotion()
    for (const row of rowsIn()) {
      const top = row.offsetTop
      const was = seen.current.get(idOf(row))
      next.set(idOf(row), top)
      if (was === undefined || isStill || Math.abs(was - top) < 1) continue
      row.animate(
        [
          { transform: `translateY(${was - top}px)` },
          { transform: 'translateY(0)' },
        ],
        { duration: SETTLE_MS, easing: SETTLE_EASE },
      )
    }
    seen.current = next
  }, [rowsIn])

  /** The rows as React left them, noting where they were on the screen. */
  const putDown = useCallback(
    (held: Hand) => {
      const list = listRef.current
      cancelAnimationFrame(held.frame)
      held.letGo()
      hand.current = null
      if (!list) return
      const { top } = list.getBoundingClientRect()
      for (const row of held.rows) {
        seen.current.set(
          idOf(row),
          row.getBoundingClientRect().top - top + list.scrollTop,
        )
      }
      const candles = held.rows.findIndex((row) => idOf(row) === CANDLES_ROW)
      for (const [index, row] of held.rows.entries()) {
        row.style.transform = ''
        row.toggleAttribute('data-under', index > candles)
      }
      delete held.row.dataset.held
      delete list.dataset.sorting
    },
    [listRef],
  )

  const finish = useCallback(
    (isKept: boolean) => {
      const held = hand.current
      if (!held) return
      const { isMoving, from, to } = held
      if (!isMoving) {
        held.letGo()
        hand.current = null
        return
      }
      const { rows: before, onDrop: drop, onLook: look } = live.current
      putDown(held)
      if (isKept && to !== from) {
        // In one go, or the rows are back where they were for a frame.
        flushSync(() => drop(moveRow(before, from, to)))
      }
      look(null)
      if (!isKept || to === from) settle()
    },
    [putDown, settle],
  )

  const follow = useCallback(() => {
    const held = hand.current
    const list = listRef.current
    if (!held || !list) return
    const box = list.getBoundingClientRect()
    const isPast =
      held.y < box.top + EDGE_PX
        ? -SCROLL_PX
        : held.y > box.bottom - EDGE_PX
          ? SCROLL_PX
          : 0
    const { scrollTop } = list
    if (isPast) list.scrollTop += isPast

    const { height, from } = held
    const last = held.rows.length - 1
    const moved = held.y - held.startY + list.scrollTop - held.startScroll
    const top = Math.max(
      -GIVE_PX,
      Math.min(last * height + GIVE_PX, from * height + moved),
    )
    held.row.style.transform = `translateY(${top - from * height}px)`
    const to = Math.max(0, Math.min(last, Math.round(top / height)))
    if (to !== held.to) {
      held.to = to
      const next = moveRow(live.current.rows, from, to)
      const candles = next.indexOf(CANDLES_ROW)
      for (const [index, row] of held.rows.entries()) {
        row.toggleAttribute('data-under', next.indexOf(idOf(row)) > candles)
        if (index === from) continue
        const step =
          index > from && index <= to ? -1 : index < from && index >= to ? 1 : 0
        row.style.transform = step ? `translateY(${step * height}px)` : ''
      }
      list.style.setProperty('--slot', `${to * height}px`)
      live.current.onLook(next)
    }
    // Only while there is somewhere left to go.
    if (list.scrollTop !== scrollTop) {
      held.frame = requestAnimationFrame(follow)
    }
  }, [listRef])

  const onPointerDown = useCallback(
    (event: ReactPointerEvent) => {
      const { target, pointerId, clientY: startY } = event
      const list = listRef.current
      if (!(target instanceof Element) || !list || hand.current) return
      if (event.button !== 0 || target.closest('[data-act]')) return
      // A finger scrolls the list. It takes a row by its handle.
      if (event.pointerType === 'touch' && !target.closest('[data-grip]')) {
        return
      }
      const row = target.closest<HTMLElement>('[data-row]')
      if (!row) return

      const move = (moved: PointerEvent) => {
        const held = hand.current
        if (!held || moved.pointerId !== pointerId) return
        held.y = moved.clientY
        if (!held.isMoving) {
          if (Math.abs(held.y - startY) < SLACK_PX) return
          held.isMoving = true
          held.rows = rowsIn()
          held.from = held.to = held.rows.indexOf(row)
          held.height = row.offsetHeight
          held.startScroll = list.scrollTop
          list.dataset.sorting = ''
          list.style.setProperty('--slot', `${held.from * held.height}px`)
          list.style.setProperty(
            '--slot-color',
            row.style.getPropertyValue('--draw') || 'var(--foreground)',
          )
          row.dataset.held = ''
          list.setPointerCapture(pointerId)
        }
        cancelAnimationFrame(held.frame)
        follow()
      }
      const up = (ended: PointerEvent) => {
        if (ended.pointerId === pointerId) finish(true)
      }
      const lost = (ended: PointerEvent) => {
        if (ended.pointerId === pointerId) finish(false)
      }
      const key = (pressed: KeyboardEvent) => {
        if (pressed.key !== 'Escape' || !hand.current?.isMoving) return
        pressed.preventDefault()
        pressed.stopPropagation()
        finish(false)
      }
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', up)
      window.addEventListener('pointercancel', lost)
      window.addEventListener('keydown', key, true)
      hand.current = {
        id: idOf(row),
        row,
        pointerId,
        startY,
        y: startY,
        startScroll: list.scrollTop,
        from: 0,
        to: 0,
        rows: [],
        height: 0,
        isMoving: false,
        frame: 0,
        letGo: () => {
          window.removeEventListener('pointermove', move)
          window.removeEventListener('pointerup', up)
          window.removeEventListener('pointercancel', lost)
          window.removeEventListener('keydown', key, true)
          if (list.hasPointerCapture(pointerId)) {
            list.releasePointerCapture(pointerId)
          }
        },
      }
    },
    [finish, follow, listRef, rowsIn],
  )

  // The list changed. One that changes under somebody's hand is not the one
  // they were putting in order.
  const order = rows.join(' ')
  useLayoutEffect(() => {
    if (hand.current?.isMoving) {
      putDown(hand.current)
      live.current.onLook(null)
    }
    settle()
  }, [order, putDown, settle])

  useEffect(
    () => () => {
      const held = hand.current
      if (!held) return
      cancelAnimationFrame(held.frame)
      held.letGo()
      hand.current = null
      if (held.isMoving) live.current.onLook(null)
    },
    [],
  )

  return {
    onPointerDown,
    isHolding: useCallback(() => hand.current?.isMoving ?? false, []),
  }
}
