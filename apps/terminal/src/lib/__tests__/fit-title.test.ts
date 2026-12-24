// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { fitTitle, titleShare } from '../fit-title'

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

  test('a Japanese phrase is never longer than its line', () => {
    // Seven letters and a full stop, on one line.
    const size = fitTitle('あなたのルールに従うアシスタント。', ROOM)
    expect(size * 7).toBeLessThanOrEqual(ROOM.width)
  })

  test('scripts that need more room between lines get it', () => {
    const room = { size: 92, width: 490, height: 160, leading: 0.86 }
    const two = 'Торгуйте со своими'
    expect(fitTitle(two, room)).toBeLessThan(160 / (0.86 + 1.14) + 1)
  })
})

describe('Japanese phrases', () => {
  const at = (text: string, width: number) =>
    fitTitle(text, { size: 100, width, height: 1000 })

  test('keeps a polite verb together, the way the browser does', () => {
    // ご確認ください。 is eight letters: at 100px it needs a little over 800.
    expect(at('受信トレイをご確認ください。', 860)).toBe(100)
    expect(at('受信トレイをご確認ください。', 700)).toBeLessThan(90)
  })

  test('may break after a comma', () => {
    expect(at('あなたのデスクを、あらゆるデバイスで。', 1010)).toBe(100)
  })
})

describe('titleShare', () => {
  test('a short title keeps the size the window gives it', () => {
    expect(titleShare('Trade with your own keys', { ems: 9.2, most: 2 })).toBe(
      1,
    )
  })

  test('a long one shrinks until it takes the lines it may', () => {
    const share = titleShare('Торгуйте со своими собственными ключами', {
      ems: 9.2,
      most: 2,
    })
    expect(share).toBeLessThan(0.8)
    expect(share).toBeGreaterThan(0.5)
  })
})
