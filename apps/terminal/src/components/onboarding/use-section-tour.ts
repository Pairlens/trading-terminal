// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'

import type { SectionTourId } from './section-tours'
import { isFirstRunSettled, useFirstRunSettled } from '@/lib/first-run'

/** Per-section "seen" map: `{ notifications: true, charts: true }`. */
export const SECTION_TOURS_SEEN_KEY = 'pairlens:section-tours-seen'
/** Global opt-out flag for all section tours. */
export const SECTION_TOURS_DISABLED_KEY = 'pairlens:section-tours-disabled'

function readSeen(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(SECTION_TOURS_SEEN_KEY)
    return raw ? (JSON.parse(raw) as Record<string, boolean>) : {}
  } catch {
    return {}
  }
}

/** Whether a tip is on screen, for the card that waits its turn behind it. */
let onScreen = false
const screenListeners = new Set<() => void>()

export function setTipOnScreen(value: boolean): void {
  if (onScreen === value) return
  onScreen = value
  for (const listener of [...screenListeners]) listener()
}

export function useTipOnScreen(): boolean {
  return useSyncExternalStore(
    (listener) => {
      screenListeners.add(listener)
      return () => screenListeners.delete(listener)
    },
    () => onScreen,
    () => false,
  )
}

/** Every mounted tour, so one retired from outside its own card leaves at once. */
const listeners = new Set<() => void>()

function notify(): void {
  for (const listener of listeners) listener()
}

function writeSeen(sectionId: SectionTourId): void {
  const next = { ...readSeen(), [sectionId]: true }
  localStorage.setItem(SECTION_TOURS_SEEN_KEY, JSON.stringify(next))
  notify()
}

/**
 * Retire a section's tour without showing it, for a caller that sends the
 * visitor straight into the flow the tour introduces. The deep links into the
 * Accounts connect flow use it: the tip would otherwise open on top of the
 * connect dialog, and under that modal dialog it could not be clicked away.
 */
export function markSectionTourSeen(sectionId: SectionTourId): void {
  if (readSeen()[sectionId]) return
  writeSeen(sectionId)
}

/** Global "no first-visit tips" opt-out. */
export function areSectionTipsDisabled(): boolean {
  return localStorage.getItem(SECTION_TOURS_DISABLED_KEY) === '1'
}

/**
 * Is this section's tour still owed? Exported for anything that must not talk
 * over it — the desktop nudge toast waits this out rather than landing on top
 * of the tour's modal.
 */
export function isSectionTourPending(sectionId: SectionTourId): boolean {
  return (
    isFirstRunSettled() && !areSectionTipsDisabled() && !readSeen()[sectionId]
  )
}

/**
 * Drives the first-open tutorial for a single section.
 *
 * A tour shows on a section's first visit once the first-run consent card is
 * answered (two overlays never stack), unless the user opted out of tips. It
 * no longer waits for the Welcome tour, which is optional now.
 */
export function useSectionTour(sectionId: SectionTourId) {
  // Bump to force a re-evaluation of localStorage after a write.
  const [, bump] = useState(0)
  // Subscribed so answering the consent card brings the tour in right away.
  useFirstRunSettled()

  useEffect(() => {
    const listener = () => bump((v) => v + 1)
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }, [])

  const showTour = isSectionTourPending(sectionId)

  const completeTour = useCallback(() => writeSeen(sectionId), [sectionId])

  const skipAll = useCallback(() => {
    localStorage.setItem(SECTION_TOURS_DISABLED_KEY, '1')
    notify()
  }, [])

  return { showTour, completeTour, skipAll }
}
