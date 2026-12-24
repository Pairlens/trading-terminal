// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { SHARE_WAIT_MS, posesAsPairlens, sharesFrom } from '../public-name'

describe('a public name', () => {
  test('may not read as Pairlens', () => {
    for (const name of [
      'Pairlens',
      'pair lens team',
      'P4irl3n5',
      'the-PAIRLENS-crew',
      'Påirlens',
    ]) {
      expect(posesAsPairlens(name)).toBe(true)
    }
  })

  test('is otherwise anything', () => {
    for (const name of ['kaito', 'Lens Pair', 'pairs of lenses', '', '🦊']) {
      expect(posesAsPairlens(name)).toBe(false)
    }
  })
})

describe('when an account may share', () => {
  const now = Date.UTC(2026, 11, 24)

  test('a new account waits, an older one does not', () => {
    const signedUp = now - 17 * 60 * 60 * 1000
    expect(sharesFrom(new Date(signedUp), now)).toBe(signedUp + SHARE_WAIT_MS)
    expect(sharesFrom(new Date(now - SHARE_WAIT_MS), now)).toBeNull()
  })

  test('an account without a date is left to the store', () => {
    expect(sharesFrom(undefined, now)).toBeNull()
    expect(sharesFrom('not a date', now)).toBeNull()
  })
})
