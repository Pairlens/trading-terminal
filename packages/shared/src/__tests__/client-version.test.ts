// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import {
  clientVersionHeader,
  isPlainVersion,
  isVersionBelow,
  parseClientVersionHeader,
} from '../client-version'

describe('client version', () => {
  test('orders versions by number, not by text', () => {
    expect(isVersionBelow('0.9.0', '0.10.0')).toBe(true)
    expect(isVersionBelow('0.10.0', '0.9.0')).toBe(false)
    expect(isVersionBelow('0.9.9', '1.0.0')).toBe(true)
    expect(isVersionBelow('0.10.1', '0.10.1')).toBe(false)
    expect(isVersionBelow('0.10.1', '0.10.2')).toBe(true)
  })

  test('answers no when either side is not x.y.z', () => {
    for (const odd of ['', 'dev', '0.10', '0.11.0-beta.1', '1.2.3.4']) {
      expect(isPlainVersion(odd)).toBe(false)
      expect(isVersionBelow(odd, '9.9.9')).toBe(false)
      expect(isVersionBelow('0.0.1', odd)).toBe(false)
    }
  })

  test('reads its own header back and nothing else', () => {
    expect(
      parseClientVersionHeader(clientVersionHeader('desktop', '0.10.0')),
    ).toEqual({ surface: 'desktop', version: '0.10.0' })
    for (const odd of [null, undefined, '', '0.10.0', 'phone/0.10.0', 'web/']) {
      expect(parseClientVersionHeader(odd)).toBeNull()
    }
  })
})
