// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { sharedWords } from '../looking-at'
import { shownBy } from '../show-word'

const shared = (a: string, b: string) => sharedWords(a.split(' '), b.split(' '))

describe('the title line only rolls the words that change', () => {
  test('another pair', () => {
    expect(
      shared(
        'Looking at BTC-USDT on OKX, 15m',
        'Looking at ETH-USDT on OKX, 15m',
      ),
    ).toEqual({ front: 2, back: 3 })
  })

  test('at least one word always rolls', () => {
    expect(shared('Looking at Discovery', 'Looking at Discovery')).toEqual({
      front: 2,
      back: 0,
    })
  })
})

describe('a word that shows a place', () => {
  test('reads the target out of its link', () => {
    expect(shownBy('#show/pane:chart')).toBe('pane:chart')
    expect(shownBy('#show/pane%3Achart')).toBe('pane:chart')
  })

  test('leaves every other link alone', () => {
    expect(shownBy('https://pairlens.finance/#show/x')).toBeNull()
    expect(shownBy('#show/')).toBeNull()
    expect(shownBy('#show/%')).toBeNull()
    expect(shownBy(undefined)).toBeNull()
  })
})
