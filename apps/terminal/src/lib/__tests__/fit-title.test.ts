// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { fitTitle } from '../fit-title'

const ROOM = { size: 92, width: 490, height: 330, leading: 0.86 }

describe('fitTitle', () => {
  test('the English it was drawn for keeps its size', () => {
    expect(fitTitle('Two quick steps before your first order', ROOM)).toBe(92)
  })

  test('one very long word makes it smaller, never cut', () => {
    const size = fitTitle('Handelsvoraussetzungen', ROOM)
    expect(size).toBeLessThan(50)
    expect(size).toBeGreaterThan(30)
  })

  test('a word of wide letters is not cut either', () => {
    // Measured in the browser: 7.6 times its size.
    const size = fitTitle('Синхронизировать', ROOM)
    expect(size * 7.6).toBeLessThan(ROOM.width * 1.16)
    expect(size).toBeLessThan(fitTitle('illustrativelyli', ROOM))
  })

  test('more words than there is height for make it smaller too', () => {
    const long = fitTitle(
      'Два коротких шага перед вашим первым ордером на бирже',
      ROOM,
    )
    expect(long).toBeLessThan(92)
  })

  test('scripts without spaces wrap between any two characters', () => {
    expect(fitTitle('最初の注文の前に、2つの短い手順', ROOM)).toBeGreaterThan(
      70,
    )
  })

  test('it never goes below the smallest size', () => {
    expect(fitTitle('x'.repeat(400), ROOM)).toBe(37)
  })
})
