// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { foldPhrase, phraseFit, phraseLength, phraseTiles } from '../arm-phrase'

describe('phraseFit', () => {
  test('fills one letter at a time, spaces or not', () => {
    expect(phraseFit('', 'ARM LIVE')).toBe(0)
    expect(phraseFit('ar', 'ARM LIVE')).toBe(2)
    expect(phraseFit('arm ', 'ARM LIVE')).toBe(3)
    expect(phraseFit('armlive', 'ARM LIVE')).toBe(7)
    expect(phraseFit('Arm Live', 'ARM LIVE')).toBe(phraseLength('ARM LIVE'))
  })

  test('anything else is not a start of it', () => {
    expect(phraseFit('x', 'ARM LIVE')).toBe(-1)
    expect(phraseFit('arn', 'ARM LIVE')).toBe(-1)
    // Longer than the phrase is not the phrase.
    expect(phraseFit('arm lives', 'ARM LIVE')).toBe(-1)
  })

  test('nobody needs the accents', () => {
    expect(phraseFit('argent reel', 'ARGENT RÉEL')).toBe(10)
    expect(phraseFit('handel na zywo', 'HANDEL NA ŻYWO')).toBe(12)
    expect(phraseFit('gercek para', 'GERÇEK PARA')).toBe(10)
    expect(phraseFit('tien that', 'TIỀN THẬT')).toBe(8)
  })

  test('a letter with marks is one tile, filled only when it is whole', () => {
    // Five things a person reads as a letter, more code points than that.
    const thai = 'เงินจริง'
    expect(phraseLength(thai)).toBe(phraseTiles(thai).length)
    expect(phraseLength(thai)).toBeLessThan(Array.from(thai).length)
    expect(phraseFit(thai, thai)).toBe(phraseLength(thai))
  })

  test('scripts written in two steps count what they show', () => {
    expect(phraseFit('リアル', 'リアル取引')).toBe(3)
    expect(phraseFit('실거래', '실거래 시작')).toBe(3)
    expect(phraseFit('實盤交易', '實盤交易')).toBe(4)
  })
})

test('a phrase never folds to nothing', () => {
  for (const phrase of ['ARM LIVE', 'РЕАЛЬНЫЕ ДЕНЬГИ', '实盘交易', 'เงินจริง'])
    expect(foldPhrase(phrase).length).toBeGreaterThan(0)
})
