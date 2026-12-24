// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * How much of the page the on-screen keyboard covers.
 *
 * Safari does not make the page smaller for it, only the visual viewport, so
 * whatever stands on the bottom of the page has to be lifted by hand.
 */
import { useEffect, useState } from 'react'

/** A browser bar that comes and goes is not a keyboard. */
const LEAST = 120

export function useKeyboardInset(on: boolean): number {
  const [inset, setInset] = useState(0)
  useEffect(() => {
    const viewport = window.visualViewport
    if (!on || !viewport) return
    const measure = () => {
      const covered = window.innerHeight - viewport.height - viewport.offsetTop
      setInset(covered > LEAST ? Math.round(covered) : 0)
    }
    measure()
    viewport.addEventListener('resize', measure)
    viewport.addEventListener('scroll', measure)
    return () => {
      viewport.removeEventListener('resize', measure)
      viewport.removeEventListener('scroll', measure)
      setInset(0)
    }
  }, [on])
  return inset
}
