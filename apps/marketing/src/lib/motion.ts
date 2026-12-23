// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The two questions every moving part of the site asks before it moves
// (packages/design-system/docs/motion.md): is it on screen, and does this
// reader want movement at all.
import { onScreen, reducedMotion } from '@pairlens/design-system/behaviors'
import { useEffect, useState } from 'react'
import type { RefObject } from 'react'

/** Whether somebody can really see an element. `share` is explained at
 * `onScreen`. */
export function useOnScreen(
  ref: RefObject<Element | null>,
  share?: number,
): boolean {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    if (!ref.current) return
    return onScreen(ref.current, setVisible, share)
  }, [ref, share])
  return visible
}

/** Whether an element has left over the top of the screen, all but the last
 * `margin` pixels of it. The bottom edge is far away, so only the top counts,
 * also after a jump down the page. */
export function useScrolledPast(
  ref: RefObject<Element | null>,
  margin = 0,
): boolean {
  const [past, setPast] = useState(false)
  useEffect(() => {
    if (!ref.current) return
    const observer = new IntersectionObserver(
      (entries) => {
        setPast(!entries[entries.length - 1].isIntersecting)
      },
      { rootMargin: `-${margin}px 0px 100000px` },
    )
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [ref, margin])
  return past
}

/** For something that moves on its own until the reader takes over. It starts
 * switched on, and off for a reader who asked for less movement. */
export function useAutoplay(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(true)
  useEffect(() => {
    if (reducedMotion()) setOn(false)
  }, [])
  return [on, setOn]
}
