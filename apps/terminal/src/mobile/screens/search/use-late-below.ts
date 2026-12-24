// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * How many late answers (`data-late`) are still under the fold, and the way to
 * the first of them.
 */
import { useCallback, useEffect, useState } from 'react'
import type { RefObject } from 'react'

export function useLateBelow(
  scrollerRef: RefObject<HTMLElement | null>,
  /** Changes when the list does. */
  stamp: string,
): { count: number; goTo: () => void } {
  const [count, setCount] = useState(0)

  const under = useCallback((): Array<HTMLElement> => {
    const scroller = scrollerRef.current
    if (!scroller) return []
    const fold = scroller.scrollTop + scroller.clientHeight
    return [
      ...scroller.querySelectorAll<HTMLElement>('[data-late][data-glide]'),
    ].filter((row) => row.offsetTop + row.offsetHeight / 2 > fold)
  }, [scrollerRef])

  useEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller) return
    let frame = 0
    const measure = () => {
      frame = 0
      setCount(under().length)
    }
    const soon = () => {
      frame ||= requestAnimationFrame(measure)
    }
    soon()
    scroller.addEventListener('scroll', soon, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      scroller.removeEventListener('scroll', soon)
    }
  }, [scrollerRef, under, stamp])

  const goTo = useCallback(() => {
    const first = under().at(0)
    if (!first) return
    scrollerRef.current?.scrollTo({
      top: first.offsetTop - 60,
      behavior: 'smooth',
    })
  }, [scrollerRef, under])

  return { count, goTo }
}
