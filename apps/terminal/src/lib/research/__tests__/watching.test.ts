// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What somebody sees while a report is made: searches that begin and end,
 * notes, charts, and the report itself while it is still being written.
 */
import { describe, expect, test } from 'bun:test'

import { readSoFar } from '../draft'
import { lineOf } from '../live-line'
import { after, errandOf, sheetText, useResearchLive } from '../live'
import { titleOfThought } from '../look-further'
import { runResearch } from '../run-research'
import { withSites, withoutSites } from '../searches'
import { askOf, coin, daily, wave } from './fixtures'
import { by, report, scripted, world } from './pretend'
import type { PluginInstance } from '@pairlens/plugin-system'
import type { ResearchLive } from '../live'
import type { ResearchEvent } from '../run-research'

const PAGE = 'https://sec.example/filing'
const search = {
  execute: async () => ({
    results: [
      {
        url: PAGE,
        title: 'The filing',
        excerpt: 'The vote is on 9 January, at noon.',
      },
    ],
  }),
} as unknown as Partial<PluginInstance>
const ask = askOf({
  about: { kind: 'one', ...coin('BTC') },
  question: 'why',
  words: 'Is the vote priced in?',
})
const note = (text: string, from?: string) => ({
  name: 'note',
  input: { text, ...(from ? { from } : {}) },
})

async function watch(...replies: Parameters<typeof scripted>): Promise<{
  events: Array<ResearchEvent>
  model: ReturnType<typeof scripted>
  done: Awaited<ReturnType<typeof runResearch>>
}> {
  const model = scripted(...replies)
  const events: Array<ResearchEvent> = []
  const done = await runResearch({
    deps: world({ search }),
    ask,
    ai: by(model),
    language: 'Spanish',
    onEvent: (event) => events.push(event),
  })
  return { events, model, done }
}
const drafts = (events: Array<ResearchEvent>) =>
  events.flatMap((event) => (event.kind === 'draft' ? [event.draft] : []))

describe('while it looks', () => {
  test('every search that begins ends, the first ones too', async () => {
    const { events } = await watch(
      { calls: [{ name: 'web_search', input: { query: 'BTC filing' } }] },
      { text: 'Done.' },
      { text: report },
    )
    const words = (kind: 'search' | 'searched') =>
      events.flatMap((event) =>
        event.kind === kind && 'words' in event ? [event.words] : [],
      )
    expect(words('search')[0]).toBe('Is the vote priced in?')
    expect(words('search').at(-1)).toBe('BTC filing')
    expect(words('searched').sort()).toEqual(words('search').sort())
  })

  test('a note is told at once, in their language, and the writer gets it', async () => {
    const { events, model } = await watch(
      {
        calls: [
          note('**La votación** es el 9 de enero.', PAGE),
          note('Mira [esto](https://evil.example).', 'https://evil.example'),
          note('La votación es el 9 de enero.', PAGE),
          note('Cayó un 4% en un mes.', 'terminal'),
          { name: 'web_search', input: { query: 'BTC filing' } },
        ],
      },
      { text: 'Nothing else.' },
      { text: report },
    )
    const notes = events.flatMap((event) =>
      event.kind === 'note' ? [event.note] : [],
    )
    expect(notes).toEqual([
      { text: 'La votación es el 9 de enero.', from: PAGE },
      // A page that nobody found says nothing here, not even without its link.
      { text: 'Cayó un 4% en un mes.' },
    ])
    const prompts = model.doStreamCalls.map(({ prompt }) =>
      JSON.stringify(prompt),
    )
    expect(prompts[0]).toContain('in Spanish')
    expect(prompts[2]).toContain(`La votación es el 9 de enero. (${PAGE})`)
  })

  test('a turn that only says something does not use one up', async () => {
    const talk = (i: number) => ({ calls: [note(`Thing ${i}.`)] })
    const look = (i: number) => ({
      calls: [{ name: 'web_search', input: { query: `more ${i}` } }],
    })
    // Six turns is what this effort has. The three that only talk are free.
    const { model } = await watch(
      ...[talk(1), look(1), talk(2), look(2), talk(3), look(3)],
      ...[look(4), look(5), look(6)],
      { text: report },
    )
    expect(model.doStreamCalls).toHaveLength(10)
  })

  test('what it thinks about is told by its title', () => {
    expect(titleOfThought('**Reading the filing**\n\nSo the')).toBe(
      'Reading the filing',
    )
    expect(titleOfThought('**One**\nx\n\n**Two**')).toBe('Two')
    expect(titleOfThought('No title, and **half of o')).toBeNull()
  })

  test('a search is said without what is only for the engine', () => {
    const at = { ...ask, where: 'sites' as const, sites: ['sec.gov', 'x.com'] }
    expect(withoutSites(withSites('BTC vote', at))).toBe('BTC vote')
    expect(withoutSites('what is site: for')).toBe('what is site: for')
  })
})

describe('while it writes', () => {
  test('the headline grows, and a block stands there once it is whole', async () => {
    const { events, done } = await watch(
      { text: 'Nothing.' },
      // Slower than it looks (every 180 ms), so that it sees every piece on a
      // busy computer too. All of it in 180 ms was a race.
      { text: report, slowly: 200, thinking: '**Weighing the vote**' },
    )
    const seen = drafts(events).filter((draft) => draft !== null)
    expect(seen.length).toBeGreaterThan(1)
    expect(events).toContainEqual({
      kind: 'thought',
      text: 'Weighing the vote',
    })
    const first = seen[0]
    expect(done.report.headline.startsWith(first.report.headline)).toBe(true)
    // What it is on is named, and none of it counts as a block yet.
    expect(seen.some(({ writing }) => writing?.kind === 'claims')).toBe(true)
    for (const { report: so, writing } of seen)
      if (writing) expect(so.blocks).toEqual([])
    expect(seen.at(-1)?.report.blocks).toEqual(done.report.blocks)
    expect(JSON.stringify(seen)).not.toContain('evil.example')
  })

  test('a report that has to be written again starts over', async () => {
    const { events, done } = await watch(
      { text: 'Nothing.' },
      { text: '{"headline":"Half of', slowly: 1 },
      { text: report },
    )
    expect(drafts(events)).toContain(null)
    expect(done.report.headline).toBe('Not yet')
  })

  test('half a document is read as far as it goes', async () => {
    const whole = JSON.stringify({
      headline: 'Not yet',
      summary: 'A vote comes.',
      blocks: [
        { kind: 'text', title: 'One', text: 'It is on 9 January.' },
        { kind: 'nonsense', title: 'Two' },
        { kind: 'text', title: 'Three', text: 'And who votes.' },
      ],
      checks: ['The count.'],
    })
    const until = (end: string) =>
      readSoFar(whole.slice(0, whole.indexOf(end) + end.length))
    expect(await until('A vote')).toMatchObject({
      headline: 'Not yet',
      summary: 'A vote',
      blocks: [],
      writing: null,
    })
    expect(await until('It is on')).toMatchObject({
      blocks: [],
      writing: {
        kind: 'text',
        title: 'One',
        lines: [{ text: 'It is on', title: false }],
      },
    })
    const third = await until('And who')
    expect(third?.blocks).toHaveLength(1)
    expect(third?.writing).toMatchObject({
      title: 'Three',
      lines: [{ text: 'And who', title: false }],
    })
    // A key behind the list closes its last one.
    expect(await until('"checks":["')).toMatchObject({ writing: null })
    expect((await until('"checks":["'))?.blocks).toHaveLength(2)
  })

  test('a figure is not shown before its page is known', async () => {
    const so = await readSoFar(
      '{"headline":"x","blocks":[{"kind":"bars","title":"Sales","bars":[{"label":"Q1","value":12',
    )
    expect(so?.writing).toEqual({ kind: 'bars', title: 'Sales', lines: [] })
  })
})

describe('what the page is told', () => {
  const start = (): ResearchLive => {
    const { start: begin } = useResearchLive.getState()
    begin('r', 4)
    return useResearchLive.getState().live['r']
  }
  const see = (...events: Array<ResearchEvent>) =>
    events.reduce((live, event) => after(live, event, ask), start())

  test('the newest errand that is still out', () => {
    const live = see(
      { kind: 'search', words: 'a' },
      { kind: 'read', tool: 'get_candles', of: 'ETH-USDT' },
      { kind: 'had', tool: 'get_candles', of: 'ETH-USDT' },
    )
    expect(errandOf(live)).toMatchObject({ kind: 'search', words: 'a' })
    const over = after(live, { kind: 'step', step: 'writing' }, ask)
    expect(errandOf(over)).toBeUndefined()
    expect(over.errands).toHaveLength(2)
  })

  test('its own chart is the first one, and nobody has two', () => {
    const candles = daily([1, 2, 3])
    const live = see(
      { kind: 'bars', bars: { name: 'ETH', candles } },
      { kind: 'bars', bars: { name: 'BTC', own: true, candles } },
      { kind: 'bars', bars: { name: 'ETH', candles: daily([9]) } },
    )
    expect(live.lines.map(({ name }) => name)).toEqual(['BTC', 'ETH'])
    expect(live.lines[1].points).toHaveLength(3)
  })

  test('a page is words on a sheet, never markup', () => {
    expect(
      sheetText(
        '## News\n![chart](https://x.example/a.png) **Oil** [rose](https://x.example) 3%, see https://x.example/b',
      ),
    ).toBe('News chart Oil rose 3%, see')
    expect(sheetText('word '.repeat(300)).length).toBeLessThan(425)
  })

  test('a long line keeps where it turned', () => {
    const line = lineOf({
      name: 'BTC',
      own: true,
      candles: wave(365, 50, 100),
    })
    expect(line.points.length).toBeLessThan(200)
    const ats = new Set(line.points.map(([at]) => at))
    for (const mark of line.marks) {
      if ('at' in mark) expect(ats.has(mark.at)).toBe(true)
    }
    expect(line.marks.map(({ kind }) => kind)).toContain('high')
    expect(lineOf({ name: 'x', candles: [] }).points).toEqual([])
  })
})
