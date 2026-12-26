// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * When the phone may say "put this on your Home Screen", unasked.
 *
 * Somebody who comes back on a second day has a reason to want it. Then twice
 * at most, three weeks apart, and never again once the guide was opened: from
 * there on it waits in Settings. It shares its fortnight with the growth
 * prompt, so nobody is asked for two things in a row.
 */
import { readEngagement } from '@/lib/growth/engagement'
import {
  GLOBAL_SPACING_MS,
  noteOtherAsk,
  readPromptState,
} from '@/lib/growth/growth-prompt'

const STORAGE_KEY = 'pairlens:mobile.install-hint'

/** Long enough to have looked at something first. */
export const SETTLE_MS = 60 * 1000
export const MOST_ASKS = 2
export const ASK_SPACING_MS = 21 * 24 * 60 * 60 * 1000

type HintState = { asks: number; lastAt: number | null; over: boolean }

function read(): HintState {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    if (stored && typeof stored.asks === 'number') return stored
  } catch {
    // Unreadable is never asked. The cap still holds from here on.
  }
  return { asks: 0, lastAt: null, over: false }
}

function write(state: HintState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    // It asks again next time, a minute in.
  }
}

export function isHintDue(startedAt: number, now = Date.now()): boolean {
  if (now - startedAt < SETTLE_MS) return false
  const { asks, lastAt, over } = read()
  if (over || asks >= MOST_ASKS) return false
  if (lastAt !== null && now - lastAt < ASK_SPACING_MS) return false
  const { lastPromptAt } = readPromptState()
  if (lastPromptAt !== null && now - lastPromptAt < GLOBAL_SPACING_MS)
    return false
  return readEngagement().days.length >= 2
}

export function markHintShown(now = Date.now()): void {
  const state = read()
  write({ ...state, asks: state.asks + 1, lastAt: now })
  noteOtherAsk(now)
}

/** The guide was opened, from anywhere. */
export function markHintOver(): void {
  write({ ...read(), over: true })
}
