// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Welcome tour state, plus the acknowledgment record the trading gate reads.
 *
 * The `/onboarding` route is an optional tour now: nothing redirects to it,
 * and finishing it unlocks nothing. What used to make it mandatory moved to
 * the two things that actually guard money, a declared country and accepted
 * acknowledgments, asked by the "Before you trade" gate at the first account
 * (lib/trading-readiness.ts). `ONBOARDING_KEY` keeps its old name so tours
 * completed before the change still count as completed.
 */

import {
  LEGAL_VERSION,
  isLegalAcknowledgmentCurrent,
  parseLegalAcknowledgment,
} from '@pairlens/shared/legal-acknowledgments'

import type { LegalAcknowledgmentRecord } from '@pairlens/shared/legal-acknowledgments'
import type { ColorMode } from '@/lib/settings/color-mode'

export { LEGAL_VERSION }

/** Set when the Welcome tour is finished. Gates nothing. */
export const ONBOARDING_KEY = 'pairlens:onboarding-completed'
const SELECTIONS_KEY = 'pairlens:onboarding-selections'
export const LEGAL_ACK_KEY = 'pairlens:legal-acknowledged'
/** Per-section "seen" map: `{ notifications: true, charts: true }`. */
export const SECTION_TOURS_SEEN_KEY = 'pairlens:section-tours-seen'
/** Global opt-out flag for all section tours. */
export const SECTION_TOURS_DISABLED_KEY = 'pairlens:section-tours-disabled'

export type OnboardingSelections = {
  language?: string
  currency?: string
  /** Color mode — 'system' follows the OS. Same values next-themes takes. */
  theme: ColorMode
  /** `theme:override` plugin id; undefined/null = the stock Pairlens look. */
  palette?: string | null
}

export function isOnboardingComplete(): boolean {
  try {
    return localStorage.getItem(ONBOARDING_KEY) === '1'
  } catch {
    return true // storage unavailable: never offer a tour we cannot record
  }
}

export function markOnboardingComplete(): void {
  try {
    localStorage.setItem(ONBOARDING_KEY, '1')
  } catch {
    // Ignore storage errors (quota, private browsing).
  }
}

export function saveOnboardingSelections(
  selections: OnboardingSelections,
): void {
  try {
    localStorage.setItem(SELECTIONS_KEY, JSON.stringify(selections))
  } catch {
    // Ignore storage errors.
  }
}

export function loadOnboardingSelections(): OnboardingSelections | null {
  try {
    const raw = localStorage.getItem(SELECTIONS_KEY)
    return raw ? (JSON.parse(raw) as OnboardingSelections) : null
  } catch {
    return null
  }
}

const legalListeners = new Set<() => void>()

/**
 * Record that every acknowledgment was accepted, at today's version.
 *
 * Unlike the tour flag this one does not swallow a storage failure: the gate
 * reads it back before any trade, so a write that did not land has to surface
 * as an error now rather than as the same gate reopening on the next order.
 */
export function markLegalAcknowledged(): void {
  const record: LegalAcknowledgmentRecord = {
    version: LEGAL_VERSION,
    at: new Date().toISOString(),
  }
  localStorage.setItem(LEGAL_ACK_KEY, JSON.stringify(record))
  for (const listener of [...legalListeners]) listener()
}

export function readLegalAcknowledgment(): LegalAcknowledgmentRecord | null {
  try {
    const raw = localStorage.getItem(LEGAL_ACK_KEY)
    return raw ? parseLegalAcknowledgment(JSON.parse(raw)) : null
  } catch {
    return null
  }
}

/** Accepted at the current version. A version bump turns this false. */
export function isLegalAcknowledged(): boolean {
  return isLegalAcknowledgmentCurrent(readLegalAcknowledgment())
}

/** This tab's acknowledgment writes and another tab's `storage` events. */
export function subscribeLegalAcknowledgment(listener: () => void): () => void {
  legalListeners.add(listener)
  const onStorage = (event: StorageEvent) => {
    if (event.key === LEGAL_ACK_KEY || event.key === null) listener()
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage)
  }
  return () => {
    legalListeners.delete(listener)
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', onStorage)
    }
  }
}
