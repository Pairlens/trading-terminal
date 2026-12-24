// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import {
  awayFrom,
  draftOf,
  isComplete,
  levelIdeas,
  newAlertDraft,
  roundLevel,
  roundStep,
  specOf,
} from '../alert-draft'
import type { AlertDraft } from '../alert-draft'
import type { SimpleAlertSpec } from '@pairlens/notification-engine/simple-alerts'

const ON = { pair: 'BTC-USDT', market: 'okx' }
const CHANNELS = { toast: true, os: false, telegram: true }

describe('a draft and the alert it stands for', () => {
  test.each<SimpleAlertSpec>([
    {
      kind: 'price-level',
      direction: 'below',
      price: 42.5,
      channels: CHANNELS,
    },
    {
      kind: 'percent-move',
      direction: 'up',
      percent: 3,
      window: '15m',
      channels: CHANNELS,
    },
  ])('go both ways', (spec) => {
    expect(specOf(draftOf(spec, ON))).toEqual(spec)
  })

  test('is complete once it says where, how much and how to reach you', () => {
    const draft: AlertDraft = { ...newAlertDraft(ON), price: 50_000 }
    expect(isComplete(draft)).toBe(true)
    expect(isComplete({ ...draft, price: 0 })).toBe(false)
    expect(isComplete({ ...draft, pair: '' })).toBe(false)
    expect(
      isComplete({
        ...draft,
        channels: { toast: false, os: false, telegram: false },
      }),
    ).toBe(false)
    // The level of an alert about a move is not looked at.
    expect(isComplete({ ...draft, way: 'either', price: 0 })).toBe(true)
  })
})

describe('round numbers', () => {
  test.each([
    [47_957, 49_000, 47_000],
    [1.0832, 1.1, 1.075],
    [0.000012, 0.00001225, 0.00001175],
    [3, 3.1, 2.9],
  ])('near %d', (price, above, below) => {
    const step = roundStep(price)
    expect(step).toBeGreaterThanOrEqual(price * 0.0199)
    for (const [level, way] of [
      [roundLevel(price, 'above'), 1],
      [roundLevel(price, 'below'), -1],
    ]) {
      // On that side, far enough to be news, and really a multiple.
      expect((level - price) * way).toBeGreaterThan(price * 0.0029)
      expect(Math.abs(level / step - Math.round(level / step))).toBeLessThan(
        1e-6,
      )
    }
    expect(roundLevel(price, 'above')).toBeCloseTo(above, 8)
    expect(roundLevel(price, 'below')).toBeCloseTo(below, 8)
  })

  test('without a price there is none', () => {
    expect(roundLevel(0, 'above')).toBe(0)
    expect(levelIdeas([])).toEqual([])
  })
})

test('the ideas run from the highest down, each number once', () => {
  const ideas = levelIdeas([
    { high: 49_000, low: 45_120.123, close: 46_000 },
    { high: 48_100, low: 46_000, close: 47_957.234 },
  ])
  const prices = ideas.map((idea) => idea.price)
  expect(prices).toEqual([...prices].sort((a, b) => b - a))
  expect(new Set(prices).size).toBe(prices.length)
  // The highest is a round number too: it is said once.
  expect(ideas.map((idea) => idea.id)).toEqual([
    'highest',
    'now',
    'roundDown',
    'lowest',
  ])
  expect(prices[1]).toBe(47_957.2)
})

test('how far it has to go is below zero once it is past it', () => {
  expect(awayFrom(110, 100, 'above')).toBeCloseTo(10)
  expect(awayFrom(90, 100, 'above')).toBeCloseTo(-10)
  expect(awayFrom(90, 100, 'below')).toBeCloseTo(10)
})
