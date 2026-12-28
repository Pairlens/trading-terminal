// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Today in New York, ISO 'YYYY-MM-DD'.
 *
 * One clock for whoever asks, looked at once a minute, and a render only when
 * the day turns: every day heading of a calendar can ask for itself, and a board
 * left open overnight moves on by itself.
 */
import { useSyncExternalStore } from 'react'

import { newYorkDay } from '@/lib/equities/new-york-day'

const readers = new Set<() => void>()
let clock: ReturnType<typeof setInterval> | undefined

function follow(look: () => void) {
  readers.add(look)
  clock ??= setInterval(() => readers.forEach((read) => read()), 60_000)
  return () => {
    readers.delete(look)
    if (readers.size > 0) return
    clearInterval(clock)
    clock = undefined
  }
}

const today = () => newYorkDay()

export function useNewYorkDay(): string {
  return useSyncExternalStore(follow, today, today)
}
