// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { createInstance } from 'i18next'

import en from '../../../locales/en/translation.json'
import {
  aiText,
  askTitle,
  daysAgo,
  dollars,
  failureText,
  goodText,
  outReason,
  partName,
  percentText,
  priceText,
  tickText,
} from '../words'
import {
  DAY,
  TODAY,
  askOf,
  coin,
  company,
  entryOf,
} from '@/lib/research/__tests__/fixtures'

const i18n = createInstance()
await i18n.init({
  lng: 'en',
  resources: { en: { translation: en } },
  interpolation: { escapeValue: false },
})
const { t } = i18n

const { ref } = coin('SOL')
const price = { ref, pair: 'SOL-USDT', frame: '1d' as const }
// Noon, so that it is the same day in every time zone people live in.
const day = Date.UTC(2027, 0, 9, 12)

describe('the question', () => {
  test('is a sentence with the name in it, unless they wrote their own', () => {
    expect(askTitle(t, askOf(), 'en')).toBe('Read the chart of SOL')
    expect(askTitle(t, askOf({ words: 'Is it over?' }), 'en')).toBe(
      'Is it over?',
    )
    expect(
      askTitle(
        t,
        askOf({
          about: { kind: 'one', ...company('NVDA') },
          question: 'compare',
          others: [company('AMD'), company('TSM')],
        }),
        'en',
      ),
    ).toBe('Compare NVDA with AMD and TSM')
  })

  test('a part they added is called what they called it', () => {
    expect(partName(t, 'chart', 'trend')).toBe('Trend')
    expect(partName(t, 'chart', 'What about Mondays?')).toBe(
      'What about Mondays?',
    )
  })
})

describe('how long it holds', () => {
  test('says the day, and the prices that would end it', () => {
    expect(goodText(t, { day, because: 'age' }, 'en')).toBe(
      'Good until January 9.',
    )
    expect(goodText(t, { day, because: 'numbers' }, 'en')).toBe(
      'Good until its next numbers on January 9.',
    )
    expect(
      goodText(
        t,
        { day, because: 'age', price: { ...price, above: 72.2, below: 55 } },
        'en',
      ),
    ).toBe(
      'Good until January 9, or until a day closes above $72.20 or below $55.00.',
    )
    expect(
      goodText(
        t,
        { day, because: 'age', price: { ...price, frame: '4h', above: 72.2 } },
        'en',
      ),
    ).toBe('Good until January 9, or until a 4h candle closes above $72.20.')
  })

  test('and why it no longer does', () => {
    const good = {
      day,
      because: 'age' as const,
      price: { ...price, above: 72.2 },
    }
    expect(
      outReason(t, entryOf({ good, out: { at: day, by: 'above', close: 74 } })),
    ).toContain('SOL closed at $74.00, above the $72.20')
    expect(
      outReason(
        t,
        entryOf({
          good: { day, because: 'event', event: 'The Fed decides' },
          out: { at: day, by: 'day' },
        }),
      ),
    ).toBe('This is over: The Fed decides')
    expect(outReason(t, entryOf())).toBe('')
  })

  test('midnights are counted, not hours', () => {
    const noon = new Date(2026, 11, 26, 12).getTime()
    expect(daysAgo(new Date(2026, 11, 26, 0, 1).getTime(), noon)).toBe(0)
    expect(daysAgo(new Date(2026, 11, 25, 23, 59).getTime(), noon)).toBe(1)
    expect(daysAgo(noon - 9 * DAY, noon)).toBe(9)
  })
})

describe('figures', () => {
  test('a price is written the way its kind of thing is', () => {
    expect(priceText(ref, 61.52)).toBe('$61.52')
    expect(dollars(72.2)).toBe('$72.20')
    expect(
      priceText({ cls: 'nft', market: 'ethereum', id: '0xabc' }, 2.35),
    ).toBe('2.35 ETH')
    expect(
      priceText({ cls: 'prediction', market: 'kalshi', id: 'FED' }, 0.62),
    ).toContain('62')
  })

  test('an axis has no zeros to spare', () => {
    expect(['$90.00', '$1.50', '$1,200', '0.0012'].map(tickText)).toEqual([
      '$90',
      '$1.5',
      '$1,200',
      '0.0012',
    ])
    expect([3.24, 38.2].map(percentText)).toEqual(['3.2%', '38%'])
  })
})

test('who writes it, with how hard it thinks when that can be set', () => {
  expect(aiText(t, { modelName: 'Opus 5.6', effort: 'medium' }, 'en')).toBe(
    'Opus 5.6, medium effort',
  )
  expect(aiText(t, { modelName: 'Llama', effort: null }, 'en')).toBe('Llama')
})

test('a failure is told by what can be done about it', () => {
  const told = (kind: 'quota' | 'auth' | 'nothing' | 'unknown') =>
    failureText(
      t,
      entryOf({ askedAt: TODAY, failure: { kind: kind as 'nothing' } }),
    )
  const all = (['quota', 'auth', 'nothing', 'unknown'] as const).map(told)
  expect(new Set(all).size).toBe(4)
})

test('nobody counts the cents of a bitcoin', () => {
  expect(dollars(92_137.42)).toBe('$92,137')
  expect(dollars(10_000)).toBe('$10,000')
  expect(dollars(9_999.5)).toBe('$9,999.50')
  expect(dollars(72.2)).toBe('$72.20')
})
