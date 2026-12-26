// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { holderOf } from '../../scripts/launch-button'

/** The button of the hero with its top edge here, on the screen. */
const at = (top: number) => ({ top, bottom: top + 52 })

describe('who has Launch in browser', () => {
  test('the hero, at the top of the page', () => {
    expect(holderOf('hero', undefined, at(144))).toBe('hero')
    expect(holderOf('bar', undefined, at(144))).toBe('hero')
  })

  test('the bar, once the hero is out of sight', () => {
    expect(holderOf('hero', 'away', at(-60))).toBe('bar')
    expect(holderOf('bar', 'in', at(-400))).toBe('bar')
  })

  test('the bar, until the hero has come out from under it', () => {
    expect(holderOf('bar', 'in', at(40))).toBe('bar')
    expect(holderOf('bar', 'in', at(71))).toBe('bar')
    expect(holderOf('bar', 'in', at(72))).toBe('hero')
  })

  test('it does not go back and forth over a few pixels', () => {
    expect(holderOf('hero', 'in', at(66))).toBe('hero')
    expect(holderOf('hero', 'in', at(60))).toBe('bar')
  })

  test('the hero, when the bar leaves while it is in sight', () => {
    expect(holderOf('bar', 'out', at(20))).toBe('hero')
  })
})
