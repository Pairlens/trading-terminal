// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { beforeEach, describe, expect, test } from 'bun:test'

import { installBrowserGlobals } from '../../lib/security/vault/__tests__/test-globals'
import {
  DAY,
  TODAY,
  askOf,
  coin,
  entryOf,
  reportOf,
  savedList,
} from '../../lib/research/__tests__/fixtures'

const storage = installBrowserGlobals()

const {
  MAX_REPORTS,
  existingFor,
  keepMaterial,
  keptMaterial,
  useResearchStore,
} = await import('../research-store')

const { add, change, finish, open, remove } = useResearchStore.getState()
const ids = () => useResearchStore.getState().items.map(({ id }) => id)
const now = TODAY + 3_600_000

beforeEach(() => {
  storage.clear()
  useResearchStore.setState({ items: [], reports: {} })
})

describe('asking for what is there already', () => {
  test('finds the report while it holds', () => {
    add(entryOf())
    expect(existingFor(askOf(), now)?.id).toBe('r-1')
    // From another exchange, in another shape: it is the same question.
    expect(
      existingFor(
        askOf({ about: { kind: 'one', ...coin('SOL', 'kraken') }, parts: [] }),
        now,
      )?.id,
    ).toBe('r-1')
    expect(existingFor(askOf({ question: 'why' }), now)).toBeNull()
  })

  test('not once its last day is over, or its price has left', () => {
    add(entryOf())
    expect(existingFor(askOf(), now + 20 * DAY)).toBeNull()
    change('r-1', () => ({ out: { at: now, by: 'above', close: 80 } }))
    expect(existingFor(askOf(), now)).toBeNull()
  })

  test('one that is being written counts, one that failed does not', () => {
    add(entryOf({ status: 'failed', good: undefined }))
    expect(existingFor(askOf(), now)).toBeNull()
    add(entryOf({ id: 'r-2', status: 'working', good: undefined }))
    expect(existingFor(askOf(), now)?.id).toBe('r-2')
  })

  test('the newest look is the one that counts', () => {
    add(entryOf())
    add(entryOf({ id: 'r-2', askedAt: TODAY + DAY, previous: 'r-1' }))
    expect(existingFor(askOf(), now)?.id).toBe('r-2')
  })
})

describe('the list', () => {
  test('is on the device after a reload, and so is each report', () => {
    add(entryOf({ status: 'working', good: undefined }))
    finish('r-1', reportOf(), { good: { day: now + DAY, because: 'age' } })
    useResearchStore.setState({ reports: {} })
    expect(open('r-1')?.headline).toBe('Almost')
    const saved = JSON.parse(storage.getItem('pairlens:research.reports')!)
    expect(saved.items).toHaveLength(1)
    expect(saved.items[0]).toMatchObject({ id: 'r-1', status: 'done' })
    expect(open('r-9')).toBeNull()
  })

  test('what was read so far goes when the report is done', () => {
    add(entryOf({ status: 'working' }))
    const kept = { pages: [], facts: [], notes: 'x', looked: true }
    keepMaterial('r-1', kept)
    expect(keptMaterial('r-1')).toEqual(kept)
    finish('r-1', reportOf(), {})
    expect(keptMaterial('r-1')).toBeNull()
  })

  test('the oldest makes room, and takes its report with it', () => {
    for (let i = 0; i < MAX_REPORTS; i++) {
      add(entryOf({ id: `r-${i}`, askedAt: TODAY + i }))
      finish(`r-${i}`, reportOf(), {})
    }
    add(entryOf({ id: 'new', askedAt: TODAY + DAY }))
    expect(ids()).toHaveLength(MAX_REPORTS)
    expect(ids()[0]).toBe('new')
    expect(ids()).not.toContain('r-0')
    expect(storage.getItem('pairlens:research.report.r-0')).toBeNull()
  })

  test('a look that is deleted leaves the ones around it joined', () => {
    add(entryOf())
    add(entryOf({ id: 'r-2', askedAt: TODAY + 1, previous: 'r-1' }))
    add(entryOf({ id: 'r-3', askedAt: TODAY + 2, previous: 'r-2' }))
    remove('r-2')
    const [last, first] = useResearchStore.getState().items
    expect(last.previous).toBe('r-1')
    expect(first.next).toBe('r-3')
  })

  test('a change never brings back what another window deleted', () => {
    add(entryOf())
    storage.setItem(...savedList([]))
    change('r-1', () => ({ readAt: 1 }))
    expect(ids()).toEqual([])
  })
})
