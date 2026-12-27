// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { expect, test } from 'bun:test'

import { dateText } from '../format-time'

// Noon, so that it is the same day in every time zone people live in.
const now = Date.UTC(2026, 11, 27, 12)

test('a day of long ago says its year', () => {
  expect(dateText(Date.UTC(2026, 11, 24, 12), 'en', now)).toBe('December 24')
  expect(dateText(Date.UTC(2027, 2, 1, 12), 'en', now)).toBe('March 1')
  expect(dateText(Date.UTC(2025, 11, 24, 12), 'en', now)).toBe(
    'December 24, 2025',
  )
  expect(dateText(Date.UTC(2023, 11, 24, 12), 'es', now)).toBe(
    '24 de diciembre de 2023',
  )
})
