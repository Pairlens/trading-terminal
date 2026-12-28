// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { asksToRun } from '../run-keys'
import { isApple } from '@/lib/keybindings/chord'

const press = (over: Partial<KeyboardEvent> = {}, inside = false) =>
  ({
    key: 'Enter',
    code: 'Enter',
    metaKey: isApple,
    ctrlKey: !isApple,
    altKey: false,
    shiftKey: false,
    repeat: false,
    defaultPrevented: false,
    target: { closest: () => (inside ? {} : null) },
    ...over,
  }) as unknown as KeyboardEvent

describe('the keys that run a script', () => {
  test('work from anywhere on the page', () => {
    expect(asksToRun(press())).toBe(true)
    expect(asksToRun(press({ target: {} as EventTarget }))).toBe(true)
    expect(asksToRun(press({ target: null }))).toBe(true)
  })

  test('but not from another field or a window over the page', () => {
    expect(asksToRun(press({}, true))).toBe(false)
  })

  test('once per press, and only once when the editor had it', () => {
    expect(asksToRun(press({ repeat: true }))).toBe(false)
    expect(asksToRun(press({ defaultPrevented: true }))).toBe(false)
  })

  test('are not Enter alone', () => {
    expect(asksToRun(press({ metaKey: false, ctrlKey: false }))).toBe(false)
  })
})
