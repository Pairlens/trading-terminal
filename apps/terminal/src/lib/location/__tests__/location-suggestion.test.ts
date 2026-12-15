// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import {
  regionOfLanguageTag,
  suggestCountry,
  suggestCountryFrom,
} from '@/lib/location/location-suggestion'
import { TIME_ZONE_COUNTRIES } from '@/lib/location/timezone-countries'
import { countryByCode } from '@/lib/countries'

describe('suggestCountryFrom', () => {
  test('the time zone wins when it names a country', () => {
    expect(
      suggestCountryFrom(
        { timeZone: 'Europe/Madrid', languages: ['es-AR'] },
        TIME_ZONE_COUNTRIES,
      ),
    ).toEqual({ code: 'ES', source: 'time-zone' })
  })

  test('legacy link names resolve too', () => {
    for (const [zone, code] of [
      ['America/Buenos_Aires', 'AR'],
      ['Asia/Calcutta', 'IN'],
      ['US/Eastern', 'US'],
    ] as const) {
      expect(TIME_ZONE_COUNTRIES[zone]).toBe(code)
    }
  })

  test('falls back to the language region when the zone says nothing', () => {
    expect(
      suggestCountryFrom(
        { timeZone: 'UTC', languages: ['en', 'pt-BR'] },
        TIME_ZONE_COUNTRIES,
      ),
    ).toEqual({ code: 'BR', source: 'language' })
  })

  test('no usable signal means no suggestion, never a guess', () => {
    expect(
      suggestCountryFrom(
        { timeZone: 'Etc/GMT+3', languages: ['en', 'es-419'] },
        TIME_ZONE_COUNTRIES,
      ),
    ).toBeNull()
    expect(suggestCountryFrom({}, TIME_ZONE_COUNTRIES)).toBeNull()
  })

  test('only suggests countries the picker can show', () => {
    for (const code of new Set(Object.values(TIME_ZONE_COUNTRIES))) {
      expect(countryByCode(code)).toBeTruthy()
    }
  })
})

describe('regionOfLanguageTag', () => {
  test('reads country regions and ignores numeric ones', () => {
    expect(regionOfLanguageTag('es-ES')).toBe('ES')
    expect(regionOfLanguageTag('zh-Hant-TW')).toBe('TW')
    expect(regionOfLanguageTag('es-419')).toBeNull()
    expect(regionOfLanguageTag('en')).toBeNull()
    expect(regionOfLanguageTag('not a tag')).toBeNull()
  })
})

describe('suggestCountry', () => {
  test('answers from this process without throwing', async () => {
    const suggestion = await suggestCountry()
    if (suggestion) expect(countryByCode(suggestion.code)).toBeTruthy()
  })
})
