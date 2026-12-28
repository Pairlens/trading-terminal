// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useEffect, useState } from 'react'

import { GROW_MS } from './open-from'
import { afterPaint } from '@/lib/after-paint'

/** Few enough that a phone draws them between two frames. */
const AT_A_TIME = 6

/**
 * How many of a long list are on the page.
 *
 * Putting a hundred cards there takes a phone a quarter of a second, and
 * nothing else moves meanwhile. While the screen is still growing out of what
 * was pressed that reads as a stutter, so it opens on the `first` ones, as many
 * as fit on it, and the rest follow a few at a time once it stands.
 */
export function useFillingIn(total: number, first: number): number {
  const [stands, setStands] = useState(false)
  const [shown, setShown] = useState(first)

  useEffect(() => {
    const opened = setTimeout(() => setStands(true), GROW_MS)
    return () => clearTimeout(opened)
  }, [])

  const more = stands && shown < total
  useEffect(() => {
    if (!more) return
    return afterPaint(() => setShown((n) => n + AT_A_TIME))
  }, [more, shown])

  return Math.min(shown, total)
}
