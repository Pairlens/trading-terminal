// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useEffect, useState } from 'react'

/**
 * The time, once a second, for whatever counts up on screen.
 *
 * One clock for everything that shows an age together: thirty rows with a
 * timer each would drift, and two mints of the same second would not agree on
 * how old they are.
 */
export function useTick(active = true): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [active])
  return now
}
