// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useEffect, useState } from 'react'

import { usePairlens } from '@/lib/pairlens-provider'

/** Long enough for the first screen to stand and to have its prices. */
const SETTLE_MS = 2_500

/**
 * True once the start is over: the plugins are in and the first screen has had
 * its turn. For the parts of the terminal that nobody waits for, so that their
 * code is not in the way of what somebody does wait for.
 */
export function useSettled(): boolean {
  const { pluginsReady } = usePairlens()
  const [settled, setSettled] = useState(false)
  useEffect(() => {
    if (!pluginsReady) return
    const timer = window.setTimeout(() => setSettled(true), SETTLE_MS)
    return () => window.clearTimeout(timer)
  }, [pluginsReady])
  return settled
}
