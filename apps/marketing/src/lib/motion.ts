// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The two questions every moving part of the site asks before it moves
// (packages/design-system/docs/motion.md): is it on screen, and does this
// reader want movement at all.
import { onScreen, reducedMotion } from '@pairlens/design-system/behaviors'
import { useEffect, useState } from 'react'
import type { RefObject } from 'react'

/** Whether an element is on screen, by at least `threshold` of its height. */
export function useOnScreen(
  ref: RefObject<Element | null>,
  threshold = 0.25,
): boolean {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    if (!ref.current) return
    return onScreen(ref.current, setVisible, threshold)
  }, [ref, threshold])
  return visible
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
