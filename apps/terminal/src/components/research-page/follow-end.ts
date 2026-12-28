// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Where the page of a report is while something is being written in it.
 *
 * It goes along with what is written until the question is at the top, so
 * that whoever asked can read from there. The page is theirs as soon as they
 * move it, and it goes along again when they come back to the end, as in the
 * assistant's chat.
 *
 * It glides there by itself and not with the browser's smooth scroll. That one
 * starts again with every word, so it is always on its way somewhere, also
 * when a finger wants the page to go somewhere else.
 */
import { useEffect, useRef } from 'react'
import type { RefObject } from 'react'

import { prefersReducedMotion } from '@/lib/motion/reduced-motion'

/** Until the question is at the top, along with the end, or not at all. */
export type Going = 'question' | 'end' | 'free'

/** What is written, and the window it is seen through, in pixels. */
export type Place = {
  top: number
  bottom: number
  /** The lines that its question and its end may come to. */
  first: number
  last: number
}

/** Room above the question, and for the field below the answer. */
const ABOVE = 18
const BELOW = 92
/** This far below the last line still counts as being at the end. */
const NEAR = 48
/** What comes last, often a drawing, is there after the last word. */
const LAST_ARRIVAL_MS = 300
/** After this long, two thirds of the way are behind it. */
const GLIDE_MS = 70

/** How far the page has to go. Up only for a question that is above it. */
export function wayTo(
  going: Going,
  { top, bottom, first, last }: Place,
  starts = false,
): number {
  if (going === 'free') return 0
  const past = Math.max(0, bottom - last)
  if (going === 'end') return past
  const over = top - first
  return over < 0 ? (starts ? over : 0) : Math.min(over, past)
}

/** What it means that the page has moved. Down is more than zero. */
export function afterScroll(going: Going, went: number, place: Place): Going {
  const { top, bottom, first, last } = place
  // Past it, on what stands below.
  if (bottom < first) return 'free'
  const atEnd = bottom <= last + NEAR
  if (went > 1 && atEnd) return top < first - 1 ? 'end' : 'question'
  // A page that became shorter moves up too, and stays at the end.
  if (went < -1 && !atEnd) return 'free'
  return going
}

const KEYS_UP = /^(ArrowUp|PageUp|Home)$/

/** Goes along with `ref`, which is somewhere in a report. */
export function useFollowsEnd(
  ref: RefObject<HTMLElement | null>,
  /** Another number than before starts over. */
  follow: boolean | number,
  /** False once all of it is there. */
  grows: boolean,
): void {
  const growing = useRef(true)
  useEffect(() => {
    growing.current = true
    if (grows) return
    const timer = setTimeout(() => {
      growing.current = false
    }, LAST_ARRIVAL_MS)
    return () => clearTimeout(timer)
  }, [grows, follow])

  useEffect(() => {
    const element = ref.current
    // Not its column: that has no box of its own on a phone.
    const page = element?.closest('.rs-report')
    const scroller = element?.closest('.rs')
    if (!follow || !element || !page || !scroller) return
    let going: Going = 'question'
    let starts = true
    let touched = false
    let before = scroller.scrollTop
    let frame = 0
    let since = 0
    const place = (): Place => {
      const { top, bottom } = element.getBoundingClientRect()
      const room = scroller.getBoundingClientRect()
      return { top, bottom, first: room.top + ABOVE, last: room.bottom - BELOW }
    }
    const glide = (now: number) => {
      frame = 0
      const way = touched ? 0 : wayTo(going, place(), starts)
      const share = prefersReducedMotion()
        ? 1
        : 1 - Math.exp((since - now) / GLIDE_MS)
      since = now
      const step = Math.sign(way) * Math.max(1, Math.abs(way) * share)
      const from = scroller.scrollTop
      if (Math.abs(way) >= 1) scroller.scrollTop += step
      before = scroller.scrollTop
      // It is there, or the page ends here.
      if (before === from) starts = false
      else frame = requestAnimationFrame(glide)
    }
    const sizes = new ResizeObserver(() => {
      if (!growing.current || touched || frame !== 0) return
      since = performance.now()
      frame = requestAnimationFrame(glide)
    })
    sizes.observe(page)

    const by = new AbortController()
    const { signal } = by
    const quietly = { passive: true, signal }
    const letGo = () => {
      going = 'free'
    }
    scroller.addEventListener(
      'scroll',
      () => {
        const went = scroller.scrollTop - before
        before = scroller.scrollTop
        going = afterScroll(going, went, place())
      },
      quietly,
    )
    // Before the page has moved, so that no word that arrives pulls it back.
    scroller.addEventListener(
      'wheel',
      (event) => {
        if ((event as WheelEvent).deltaY < 0) letGo()
      },
      quietly,
    )
    scroller.addEventListener(
      'touchstart',
      () => {
        touched = true
      },
      quietly,
    )
    scroller.addEventListener('touchmove', letGo, quietly)
    for (const end of ['touchend', 'touchcancel'])
      scroller.addEventListener(
        end,
        () => {
          touched = false
        },
        quietly,
      )
    // Only its scroll bar answers for the page itself.
    scroller.addEventListener(
      'pointerdown',
      (event) => {
        if (event.target === scroller) letGo()
      },
      quietly,
    )
    window.addEventListener(
      'keydown',
      ({ key }) => {
        if (KEYS_UP.test(key)) letGo()
      },
      { signal },
    )
    return () => {
      sizes.disconnect()
      cancelAnimationFrame(frame)
      by.abort()
    }
  }, [ref, follow])
}
