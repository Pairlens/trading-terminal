// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useEffect, useState } from 'react'

/** Long enough for a cold connector to load its markets and quote. */
const PATIENCE_MS = 20_000

/**
 * Whether something has been awaited for so long that a placeholder which
 * keeps breathing says something untrue. A venue that does not list a pair
 * sends no refusal on a price stream, only silence.
 *
 * `key` is what is being waited for: a new one starts the clock again.
 */
export function useGaveUp(waiting: boolean, key: string): boolean {
  const [gaveUpOn, setGaveUpOn] = useState<string | null>(null)

  useEffect(() => {
    if (!waiting) return
    const timer = setTimeout(() => setGaveUpOn(key), PATIENCE_MS)
    return () => clearTimeout(timer)
  }, [waiting, key])

  return waiting && gaveUpOn === key
}
