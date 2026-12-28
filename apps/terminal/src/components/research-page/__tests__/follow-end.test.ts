// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The page goes along with what is written in a report until its question is
 * at the top, and it is the reader's as soon as they move it. How it does in a
 * browser, with a wheel, is in `scripts/e2e/report-answer.smoke.ts`.
 */
import { describe, expect, test } from 'bun:test'

import { afterScroll, wayTo } from '../follow-end'
import type { Going, Place } from '../follow-end'

/** A window 900 high: 18 above the question, 92 for the field below. */
const seen = (top: number, bottom: number): Place => ({
  top,
  bottom,
  first: 18,
  last: 808,
})

describe('how far the page has to go', () => {
  test('nowhere while all of the answer is to be seen', () => {
    expect(wayTo('question', seen(400, 800))).toBe(0)
  })

  test('along with the last line', () => {
    expect(wayTo('question', seen(400, 1000))).toBe(192)
  })

  test('no further than to the question', () => {
    expect(wayTo('question', seen(100, 1600))).toBe(82)
    expect(wayTo('question', seen(18, 3000))).toBe(0)
  })

  test('up to a question that is above it, and only when it was asked', () => {
    expect(wayTo('question', seen(-300, 200), true)).toBe(-318)
    // An answer that became shorter is no reason to go up in the middle of it.
    expect(wayTo('question', seen(-300, 200))).toBe(0)
  })

  test('to the last line for somebody who came back to it', () => {
    expect(wayTo('end', seen(-900, 1000))).toBe(192)
    expect(wayTo('end', seen(-900, 700))).toBe(0)
  })

  test('nowhere for somebody who moved it', () => {
    expect(wayTo('free', seen(400, 3000), true)).toBe(0)
  })
})

describe('what it means that the page has moved', () => {
  const moved = (going: Going, went: number, top: number, bottom: number) =>
    afterScroll(going, went, seen(top, bottom))

  test('up and away from the last line: they are reading', () => {
    expect(moved('question', -120, 300, 1100)).toBe('free')
    expect(moved('end', -120, -700, 1100)).toBe('free')
  })

  test('up because the page became shorter: it is still at the end', () => {
    expect(moved('question', -120, 300, 808)).toBe('question')
    expect(moved('end', -120, -700, 790)).toBe('end')
  })

  test('down to the last line: it goes along again', () => {
    expect(moved('free', 200, 300, 830)).toBe('question')
    // The question is out of sight already, so there is nothing to wait for.
    expect(moved('free', 200, -900, 830)).toBe('end')
  })

  test('down, but not to the last line: still reading', () => {
    expect(moved('free', 200, -900, 1400)).toBe('free')
  })

  test('past all of it, to what stands below', () => {
    expect(moved('end', 400, -900, -20)).toBe('free')
    expect(moved('free', 400, -900, -20)).toBe('free')
  })

  test('its own steps change nothing', () => {
    expect(moved('question', 12, 300, 1000)).toBe('question')
    expect(moved('question', 12, 300, 810)).toBe('question')
    expect(moved('question', 0, 300, 1000)).toBe('question')
  })
})
