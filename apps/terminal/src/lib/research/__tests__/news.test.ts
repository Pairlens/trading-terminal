// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { expect, test } from 'bun:test'

import { researchNews } from '../news'
import { TODAY, entryOf } from './fixtures'
import type { ResearchEntry } from '@/stores/research-store'

const kinds = (...items: Array<Partial<ResearchEntry>>) =>
  researchNews(items.map(entryOf)).map(({ kind }) => kind)

test('a report is news until it was read', () => {
  expect(kinds({})).toEqual(['done'])
  expect(kinds({ readAt: TODAY })).toEqual([])
  expect(kinds({ origin: 'again' })).toEqual(['changed'])
  expect(kinds({ status: 'failed' })).toEqual(['failed'])
  expect(kinds({ status: 'working' })).toEqual([])
})

test('an answer is news in a report that was read long ago', () => {
  const answered = { id: 'q-1', question: 'Who sold?', at: TODAY + 1 }
  expect(kinds({ readAt: TODAY, answered })).toEqual(['answered'])
  // The newest first.
  expect(kinds({}, { readAt: TODAY, answered })).toEqual(['answered', 'done'])
})

test('out of date comes before everything else, once', () => {
  const out = { at: TODAY, by: 'day' } as const
  expect(kinds({ out })).toEqual(['out'])
  expect(kinds({ out, outSeen: true, readAt: TODAY })).toEqual([])
  expect(kinds({ out, next: 'r-2', readAt: TODAY })).toEqual([])
})
