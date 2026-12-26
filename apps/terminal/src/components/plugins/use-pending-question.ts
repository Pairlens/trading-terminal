// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * A yes or no question that code can wait for.
 *
 * Whoever asks always gets an answer: a second question takes over from the
 * first, and one that is still open when its page goes away counts as a no.
 * `target` stays after the answer, so the window can close with its words on.
 */
export function usePendingQuestion<T>(): {
  target: T | null
  open: boolean
  ask: (target: T) => Promise<boolean>
  /** Answer it. The window closes, unless whoever asked keeps it. */
  settle: (yes: boolean, options?: { keepOpen?: boolean }) => void
  close: () => void
} {
  const [target, setTarget] = useState<T | null>(null)
  const [open, setOpen] = useState(false)
  const answer = useRef<((yes: boolean) => void) | null>(null)

  const reply = useCallback((yes: boolean) => {
    const waiting = answer.current
    answer.current = null
    waiting?.(yes)
  }, [])

  const ask = useCallback(
    (next: T) =>
      new Promise<boolean>((resolve) => {
        reply(false)
        answer.current = resolve
        setTarget(next)
        setOpen(true)
      }),
    [reply],
  )
  const settle = useCallback(
    (yes: boolean, options?: { keepOpen?: boolean }) => {
      if (!options?.keepOpen) setOpen(false)
      reply(yes)
    },
    [reply],
  )
  const close = useCallback(() => setOpen(false), [])

  useEffect(() => () => reply(false), [reply])

  return { target, open, ask, settle, close }
}
