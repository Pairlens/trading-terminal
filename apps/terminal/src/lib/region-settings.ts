// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useSyncExternalStore } from 'react'
import { isDeclaredCountry } from '@pairlens/shared/legal-acknowledgments'

import { track } from '@/lib/analytics-events'

export const COUNTRY_KEY = 'pairlens:country'

/**
 * Three states, all already distinguishable in storage:
 *
 *   unknown    the key is absent: nobody has been asked (an Explorer who
 *              skipped the tour, or a fresh install)
 *   declined   the key holds '': "Prefer not to say", or Settings' "Not set"
 *   declared   the key holds an ISO 3166-1 alpha-2 code the person chose
 *
 * Unknown and declined BROWSE identically (global endpoints, no refusals),
 * because every venue rule treats an empty country as "no restriction
 * applies". That is exactly why neither can TRADE: only `declared` makes a
 * profile Trading-ready (see lib/trading-readiness.ts).
 */
export type CountryState =
  | { kind: 'unknown' }
  | { kind: 'declined' }
  | { kind: 'declared'; code: string }

/** Get the user's selected country code (ISO 3166-1 alpha-2), or ''. */
export function getCountrySetting(): string {
  try {
    return localStorage.getItem(COUNTRY_KEY) ?? ''
  } catch {
    return ''
  }
}

export function getCountryState(): CountryState {
  let raw: string | null
  try {
    raw = localStorage.getItem(COUNTRY_KEY)
  } catch {
    return { kind: 'unknown' }
  }
  if (raw === null) return { kind: 'unknown' }
  if (isDeclaredCountry(raw)) return { kind: 'declared', code: raw }
  return { kind: 'declined' }
}

const listeners = new Set<() => void>()

function notify(): void {
  for (const listener of [...listeners]) listener()
}

/**
 * Follow every country change: this tab's writes, and another tab's through
 * the `storage` event. Credential provisioning and the readiness gate both
 * hang off this, so a change in Settings reaches open trading slots without a
 * reload.
 */
export function subscribeCountrySetting(listener: () => void): () => void {
  listeners.add(listener)
  const onStorage = (event: StorageEvent) => {
    if (event.key === COUNTRY_KEY || event.key === null) listener()
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage)
  }
  return () => {
    listeners.delete(listener)
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', onStorage)
    }
  }
}

/** The stored country code as React state; '' when unknown or declined. */
export function useCountrySetting(): string {
  return useSyncExternalStore(
    subscribeCountrySetting,
    getCountrySetting,
    () => '',
  )
}

/** Set the user's country code. */
export function setCountrySetting(country: string): void {
  localStorage.setItem(COUNTRY_KEY, country)
  notify()
  track('region_changed', { country })
}

/** Whether the user has explicitly set a country. */
export function isCountrySet(): boolean {
  return Boolean(getCountrySetting())
}

/** Short display label for the connection indicator. */
export function getCountryLabel(code: string): string | null {
  if (!code) return null
  return code.toUpperCase()
}

// Legacy compat — old code references these
export const getRegionSetting = (_market: string) => ''
export const setRegionSetting = (_market: string, _region: string) => {}
export const markRegionExplicitlySet = () => {}
export const isRegionExplicitlySet = () => isCountrySet()
export const getActiveRegionHint = () => getCountrySetting() || null
export const getRegionLabel = getCountryLabel
export const setAllRegions = (region: string) => {
  const map: Record<string, string> = { us: 'US', eu: 'DE', global: '' }
  setCountrySetting(map[region] ?? '')
}
