// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a first launch shows now that nothing redirects to a tour: one small
 * card over the live terminal, in two phases.
 *
 *   consent      The analytics question, asked of everyone, once. It used to
 *                be step 12 of 14 in the forced onboarding, which made every
 *                drop-off before it invisible and asked nobody who skipped.
 *                Opt-in as before: nothing loads before a yes.
 *   get started  A short checklist (the Welcome tour, a first account, sign
 *                in) for a profile that has done none of it yet.
 *
 * Section tours and the equities prompt wait for the consent phase to settle,
 * so two overlays never stack on a first launch.
 */
import { useSyncExternalStore } from 'react'

import { ANALYTICS_ENABLED_KEY, analyticsSetting } from '@/lib/analytics'
import { ONBOARDING_KEY } from '@/lib/onboarding-state'

/** `{ dismissals }`: how many times the card was closed without an answer. */
const CONSENT_PROMPT_KEY = 'pairlens:analytics-consent-prompt'
/** Set once the Get started checklist is dismissed or finished. */
const GET_STARTED_KEY = 'pairlens:get-started-dismissed'
/** Where `analyticsSetting` persists its value (synced-setting prefix). */
const ANALYTICS_STORAGE_KEY = `pairlens:${ANALYTICS_ENABLED_KEY}`

/**
 * A plain close counts as "no" for now and asks once more on the next
 * launch, then never again. Two, because one missed card is an accident and
 * a second is an answer.
 */
const MAX_CONSENT_DISMISSALS = 2

let dismissedThisSession = false
const listeners = new Set<() => void>()

function emit(): void {
  for (const listener of [...listeners]) listener()
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Storage unavailable: the card simply asks again next launch.
  }
}

function consentDismissals(): number {
  try {
    const raw = read(CONSENT_PROMPT_KEY)
    const parsed = raw ? (JSON.parse(raw) as { dismissals?: unknown }) : null
    return typeof parsed?.dismissals === 'number' ? parsed.dismissals : 0
  } catch {
    return 0
  }
}

/**
 * Has this device ever answered? Any stored value counts, including one
 * written by the old onboarding's analytics step or by Settings → Privacy,
 * which is what keeps the card away from everyone who already chose.
 */
export function hasAnalyticsAnswer(): boolean {
  return read(ANALYTICS_STORAGE_KEY) !== null
}

export function isConsentCardDue(): boolean {
  if (hasAnalyticsAnswer()) return false
  if (dismissedThisSession) return false
  return consentDismissals() < MAX_CONSENT_DISMISSALS
}

/** Yes or no, from the card. Writes the same setting Settings → Privacy edits. */
export function answerConsent(enabled: boolean): void {
  analyticsSetting.set(enabled)
  emit()
}

/** Closed without answering: off for this session, asked once more later. */
export function dismissConsent(): void {
  dismissedThisSession = true
  write(
    CONSENT_PROMPT_KEY,
    JSON.stringify({ dismissals: consentDismissals() + 1 }),
  )
  emit()
}

export function isGetStartedDismissed(): boolean {
  return read(GET_STARTED_KEY) === '1'
}

export function dismissGetStarted(): void {
  write(GET_STARTED_KEY, '1')
  emit()
}

/**
 * The checklist is for a profile that has done nothing yet. Someone who
 * finished the old forced onboarding (or the tour) is not new, so the card
 * never appears for an existing install after the upgrade.
 */
export function isNewProfile(): boolean {
  return read(ONBOARDING_KEY) !== '1'
}

/**
 * Settled = the consent card is not on screen. What section tours and the
 * equities prompt wait for.
 */
export function isFirstRunSettled(): boolean {
  return !isConsentCardDue()
}

export function subscribeFirstRun(listener: () => void): () => void {
  listeners.add(listener)
  const offAnalytics = analyticsSetting.subscribe(listener)
  return () => {
    listeners.delete(listener)
    offAnalytics()
  }
}

export function useConsentCardDue(): boolean {
  return useSyncExternalStore(subscribeFirstRun, isConsentCardDue, () => false)
}

export function useFirstRunSettled(): boolean {
  return useSyncExternalStore(subscribeFirstRun, isFirstRunSettled, () => true)
}

export function useGetStartedDismissed(): boolean {
  return useSyncExternalStore(
    subscribeFirstRun,
    isGetStartedDismissed,
    () => true,
  )
}

/** Test seam: the session flag lives in module scope. */
export function resetFirstRunSessionForTests(): void {
  dismissedThisSession = false
}
