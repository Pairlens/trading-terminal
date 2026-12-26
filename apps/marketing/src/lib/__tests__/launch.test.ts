// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { barsFor, staysHere } from '../../scripts/launch'

const press = {
  button: 0,
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
}

describe('Launch in browser', () => {
  test('a plain press leaves the page', () => {
    expect(staysHere(press)).toBe(false)
  })

  test('a press for another tab or window does not', () => {
    expect(staysHere({ ...press, button: 1 })).toBe(true)
    expect(staysHere({ ...press, metaKey: true })).toBe(true)
    expect(staysHere({ ...press, ctrlKey: true })).toBe(true)
    expect(staysHere({ ...press, shiftKey: true })).toBe(true)
  })

  test('has a handful of bars on a phone and never a crowd', () => {
    expect(barsFor(320)).toBe(6)
    expect(barsFor(390)).toBe(6)
    expect(barsFor(1440)).toBe(15)
    expect(barsFor(3440)).toBe(16)
  })
})
