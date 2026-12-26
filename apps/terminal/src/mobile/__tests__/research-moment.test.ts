// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { expect, test } from 'bun:test'

import { TODAY, entryOf } from '@/lib/research/__tests__/fixtures'
import { installBrowserGlobals } from '@/lib/security/vault/__tests__/test-globals'

installBrowserGlobals()

const { momentOf } = await import('../screens/research/moments')

test('a report has one thing to say before itself, and says it once', () => {
  const out = { at: TODAY, by: 'day' } as const
  expect(momentOf(undefined)).toBeNull()
  expect(momentOf(entryOf())).toBeNull()
  expect(momentOf(entryOf({ status: 'working' }))).toBeNull()
  expect(momentOf(entryOf({ out }))).toBe('out')
  expect(momentOf(entryOf({ out, outSeen: true }))).toBeNull()
  // There is a newer one: this is only read back.
  expect(momentOf(entryOf({ out, next: 'r-2' }))).toBeNull()
  expect(momentOf(entryOf({ origin: 'again' }))).toBe('again')
  expect(momentOf(entryOf({ origin: 'again', readAt: 1 }))).toBeNull()
  expect(momentOf(entryOf({ origin: 'again', out }))).toBe('out')
})
