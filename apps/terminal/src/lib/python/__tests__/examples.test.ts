// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import {
  BLANK_SCRIPT,
  EXAMPLE_SCRIPTS,
  isExampleScript,
} from '@/lib/python/examples'

describe('isExampleScript', () => {
  test('knows each of ours, with the files that belong to it', () => {
    for (const { source, modules } of EXAMPLE_SCRIPTS) {
      expect(isExampleScript({ source, modules })).toBe(true)
    }
  })

  test('nothing somebody wrote runs without being asked', () => {
    expect(isExampleScript({ source: BLANK_SCRIPT })).toBe(false)
    for (const { source, modules = [] } of EXAMPLE_SCRIPTS) {
      expect(isExampleScript({ source: `${source}#`, modules })).toBe(false)
      const more = [...modules, { path: 'mine.py', source: '' }]
      expect(isExampleScript({ source, modules: more })).toBe(false)
      const other = modules.map((file) => ({ ...file, source: 'x = 1' }))
      if (other.length > 0) {
        expect(isExampleScript({ source, modules: other })).toBe(false)
      }
    }
  })
})
