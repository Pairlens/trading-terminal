// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Research asked for in a conversation is the same research as on its page. */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { installBrowserGlobals } from '../../security/vault/__tests__/test-globals'
import {
  DAY,
  askOf,
  coin,
  entryOf,
  reportOf,
  savedList,
} from '../../research/__tests__/fixtures'
import { by, report, scripted, world } from '../../research/__tests__/pretend'
import type { AiChoice } from '@/lib/ai/ai-choice'
import type { ResearchEntry } from '@/stores/research-store'

const storage = installBrowserGlobals()

const { useResearchStore } = await import('@/stores/research-store')
const { forgetResearch, openDesk } = await import('@/lib/research/desk')
const { buildResearchTools } = await import('../research-tools')
const { bringsOutsideText } = await import('@/lib/copilot/outside-text')

let close = () => {}

function tools(ai: AiChoice | null = by(scripted({ text: report }))) {
  const deps = { ...world(), ai: ai ?? undefined }
  close = openDesk({ deps: () => deps, onEnded: () => {} })
  const { deep_research, read_research } = buildResearchTools(deps)
  const call = (tool: { execute?: unknown }, input: object) =>
    (tool.execute as (input: object) => Record<string, any>)(input)
  return {
    ask: (input: object) => call(deep_research, input),
    read: (id?: string) => call(read_research, { id }),
  }
}

const items = () => useResearchStore.getState().items
const put = (...entries: Array<ResearchEntry>) => {
  storage.setItem(...savedList(entries))
  useResearchStore.setState({
    items: entries,
    reports: Object.fromEntries(
      entries.map(({ id }) => [id, reportOf({ summary: 'Close above 63.' })]),
    ),
  })
}
const sol = { market: 'okx', pair: 'SOL-USDT', assetClass: 'spot' }
const holding = (over: Partial<ResearchEntry> = {}) =>
  entryOf({
    ask: askOf({ question: 'why' }),
    good: { day: Date.now() + 5 * DAY, because: 'age' },
    ...over,
  })

beforeEach(() => put())
afterEach(() => {
  for (const { id } of items()) forgetResearch(id)
  close()
})

describe('handing over', () => {
  test('starts it on the page\u2019s own list, with the AI of the conversation', () => {
    const answer = tools().ask({ ...sol, question: 'why', language: 'es' })
    expect(answer).toMatchObject({ state: 'working', id: items()[0].id })
    expect(items()[0]).toMatchObject({
      origin: 'chat',
      status: 'working',
      language: 'es',
      ai: { model: 'test' },
      ask: { question: 'why', about: { kind: 'one', name: 'SOL' } },
    })
  })

  test('a report that still holds is answered from, and none is written', () => {
    put(holding())
    const answer = tools().ask({ ...sol, question: 'why' })
    expect(answer).toMatchObject({ state: 'there', id: 'r-1' })
    expect(answer.text).toContain('Close above 63.')
    expect(items()).toHaveLength(1)
  })

  test('one that is on its way is not started twice', () => {
    const { ask } = tools()
    const first = ask({ ...sol, question: 'why' })
    expect(ask({ ...sol, question: 'why' }).id).toBe(first.id)
    expect(items()).toHaveLength(1)
  })

  test('a new one when they want it, or when the old one is over', () => {
    put(holding())
    const { ask } = tools()
    expect(ask({ ...sol, question: 'why', anew: true }).state).toBe('working')
    put(holding({ out: { at: Date.now(), by: 'day' } }))
    expect(ask({ ...sol, question: 'why' }).state).toBe('working')
  })

  test('a question of another kind of thing needs words of its own', () => {
    const { ask } = tools()
    expect(ask({ ...sol, question: 'traits' }).error).toContain('why')
    expect(items()).toHaveLength(0)
    ask({ ...sol, question: 'traits', words: 'Which pieces matter?' })
    expect(items()[0].ask).toMatchObject({
      question: 'own',
      words: 'Which pieces matter?',
    })
  })

  test('several things are a group, words are a topic', () => {
    const { ask } = tools()
    ask({
      several: [sol, { ...sol, pair: 'ETH-USDT' }],
      name: 'Majors',
      question: 'recovered',
    })
    expect(items()[0].ask.about).toMatchObject({
      kind: 'group',
      name: 'Majors',
      members: [{ name: 'SOL' }, { name: 'ETH' }],
    })
    ask({ topic: 'penguins', question: 'coins' })
    expect(items().map(({ ask: { about } }) => about.kind)).toContain('topic')
  })
})

describe('reading one', () => {
  test('the list says which ones hold', () => {
    put(
      holding(),
      holding({ id: 'r-2', out: { at: 1, by: 'day' }, ask: askOf() }),
      holding({
        id: 'r-3',
        status: 'failed',
        ask: askOf({ about: { kind: 'one', ...coin('ETH') } }),
      }),
    )
    expect(
      tools()
        .read()
        .reports.map(({ id, state }: ResearchEntry & { state: string }) => [
          id,
          state,
        ]),
    ).toEqual([
      ['r-1', 'holds'],
      ['r-2', 'out of date'],
      ['r-3', 'failed'],
    ])
  })

  test('one that is out of date says so', () => {
    put(holding({ out: { at: Date.UTC(2026, 11, 20), by: 'day' } }))
    const answer = tools().read('r-1')
    expect(answer.outOfDate).toContain('2026-12-20')
    expect(tools().read('r-9').error).toBeDefined()
  })
})

test('a report is made of what strangers wrote, so it pauses "don\u2019t ask again"', () => {
  expect(
    bringsOutsideText('deep_research', { state: 'there', text: 'x' }),
  ).toBe(true)
  expect(bringsOutsideText('read_research', { text: 'x' })).toBe(true)
  // One that has only been started brought nothing in yet.
  expect(bringsOutsideText('deep_research', { state: 'working' })).toBe(false)
  expect(bringsOutsideText('read_research', { error: 'none' })).toBe(false)
})
