// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The CLI prints the acknowledgments from `@pairlens/shared`; the terminal
 * renders them from its catalog. Accepting in one must mean accepting the same
 * words as in the other, so the English has to match to the character.
 */
import { describe, expect, test } from 'bun:test'
import {
  LEGAL_ACKNOWLEDGMENTS_EN,
  LEGAL_ACKNOWLEDGMENT_COUNT,
} from '@pairlens/shared/legal-acknowledgments'

import en from '@/locales/en/translation.json'

describe('legal acknowledgments', () => {
  const catalog = en.onboarding.legal.items as Record<string, string>

  test('the shared English matches the terminal catalog word for word', () => {
    expect(Object.keys(catalog)).toHaveLength(LEGAL_ACKNOWLEDGMENT_COUNT)
    LEGAL_ACKNOWLEDGMENTS_EN.forEach((text, index) => {
      expect(catalog[String(index)]).toBe(text)
    })
  })

  test('no dash a reader would read as generated', () => {
    for (const text of LEGAL_ACKNOWLEDGMENTS_EN) {
      for (const dash of [0x2013, 0x2014]) {
        expect(text).not.toContain(String.fromCharCode(dash))
      }
    }
  })
})
