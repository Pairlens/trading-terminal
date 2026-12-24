// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Open state of the AI switch, shared by the chip that opens it, the
 * conversation it covers and the window that makes room for it.
 */
import { useCallback, useMemo, useRef, useState } from 'react'

import type { RefObject } from 'react'

export type AiSwitcher = {
  /** `closing` while it folds back into the chip: gone for the user already. */
  phase: 'shut' | 'open' | 'closing'
  /** How tall the switch wants to be, once it has been measured. */
  room: number | null
  chipRef: RefObject<HTMLButtonElement | null>
  toggle: () => void
  /** Fold it away. `back` puts the focus on the chip again. */
  close: (back?: boolean) => void
  /** The fold is over. */
  gone: () => void
  setRoom: (room: number) => void
}

export function useAiSwitcher(): AiSwitcher {
  const [phase, setPhase] = useState<AiSwitcher['phase']>('shut')
  const [room, setRoom] = useState<number | null>(null)
  const chipRef = useRef<HTMLButtonElement>(null)

  const close = useCallback((back = false) => {
    setPhase((was) => (was === 'open' ? 'closing' : was))
    setRoom(null)
    if (back) chipRef.current?.focus({ preventScroll: true })
  }, [])
  const toggle = useCallback(() => {
    setPhase((was) => (was === 'open' ? 'closing' : 'open'))
    setRoom(null)
  }, [])
  const gone = useCallback(
    () => setPhase((was) => (was === 'closing' ? 'shut' : was)),
    [],
  )

  return useMemo(
    () => ({ phase, room, chipRef, toggle, close, gone, setRoom }),
    [phase, room, toggle, close, gone],
  )
}
