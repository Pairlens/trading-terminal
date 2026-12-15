// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A country to PREFILL, worked out on this device.
 *
 * Two signals, both local, neither sent anywhere:
 *
 *   time zone      `Intl.DateTimeFormat().resolvedOptions().timeZone`, mapped
 *                  through the tz database. Right for most single-country
 *                  zones, wrong for a traveller.
 *   language       the region of `navigator.languages` (`es-ES` → ES). Weak
 *                  alone: an Argentine in Spain may well browse in es-AR. Used
 *                  only when the time zone says nothing (UTC, an unmapped
 *                  zone, a locked-down browser).
 *
 * The rule that makes this safe: a suggestion only preselects a row in the
 * gate's picker. It is never written to `pairlens:country`, never handed to a
 * connector, and never makes a profile Trading-ready. Only the person's own
 * confirmation does that. No IP lookup, by decision: the country promise in
 * the app is "stored only on this device, never sent to Pairlens servers".
 */
import { countryByCode } from '@/lib/countries'

export type LocationSignals = {
  timeZone?: string | null
  languages?: ReadonlyArray<string> | null
}

export type CountrySuggestion = {
  code: string
  source: 'time-zone' | 'language'
}

function readSignals(): LocationSignals {
  let timeZone: string | null = null
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  } catch {
    // An engine without Intl time zones: the language signal still answers.
  }
  const languages: Array<string> = []
  if (typeof navigator !== 'undefined') {
    // Read defensively: webviews and non-browser runtimes leave either unset.
    const list = navigator.languages as ReadonlyArray<string> | undefined
    if (list && list.length > 0) languages.push(...list)
    else if (typeof navigator.language === 'string') {
      languages.push(navigator.language)
    }
  }
  return { timeZone, languages }
}

/** The region subtag of a BCP 47 tag, when it is a country (`es-419` is not). */
export function regionOfLanguageTag(tag: string): string | null {
  try {
    const region = new Intl.Locale(tag).region
    return region && /^[A-Z]{2}$/.test(region) ? region : null
  } catch {
    return null
  }
}

/**
 * Pure: the suggestion for a given set of signals and time zone table. The
 * table is a parameter so tests do not need the lazily loaded module.
 */
export function suggestCountryFrom(
  signals: LocationSignals,
  zones: Readonly<Record<string, string>>,
): CountrySuggestion | null {
  const fromZone = signals.timeZone ? zones[signals.timeZone] : undefined
  if (fromZone && countryByCode(fromZone)) {
    return { code: fromZone, source: 'time-zone' }
  }
  for (const tag of signals.languages ?? []) {
    const region = regionOfLanguageTag(tag)
    if (region && countryByCode(region)) {
      return { code: region, source: 'language' }
    }
  }
  return null
}

/** This device's suggestion. Loads the time zone table on first call. */
export async function suggestCountry(): Promise<CountrySuggestion | null> {
  const { TIME_ZONE_COUNTRIES } = await import('./timezone-countries')
  return suggestCountryFrom(readSignals(), TIME_ZONE_COUNTRIES)
}
