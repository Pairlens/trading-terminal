// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A question about a report is answered in the report, by something that can
 * read and nothing else. The rules of the report hold for every sentence and
 * every drawing of the answer.
 */
import { describe, expect, test } from 'bun:test'

import { answerFollowUp, partsOfAnswer } from '../follow-up'
import { QUESTION_READS } from '../question-reads'
import { reportText } from '../report-text'
import { askOf, coin, company, reportOf } from './fixtures'
import { VENUES, by, candles, scripted, world } from './pretend'
import type { Reply } from './pretend'
import type { AnswerOptions } from '../follow-up'
import type { LookEvent } from '../look-further'
import type { FollowUp } from '../report'
import type { MockLanguageModelV3 } from 'ai/test'
import type { PluginInstance } from '@pairlens/plugin-system'

const FILING = 'https://sec.example/filing'
const facts = (from: string) =>
  JSON.stringify({
    kind: 'facts',
    facts: [{ label: 'Sold', value: '120 million', sources: [from] }],
  })
const fence = (json: string) => `\`\`\`block\n${json}\n\`\`\``

const search = {
  execute: async () => ({
    results: [
      {
        url: FILING,
        title: 'The filing',
        excerpt: 'It sold 120 million on 4 December.',
        publishDate: '2026-12-20',
      },
    ],
  }),
} as unknown as Partial<PluginInstance>

const looks: Reply = {
  text: 'Let me look that up.',
  calls: [{ name: 'web_search', input: { query: 'BTC who sold' } }],
}

let turn = 0
const run = (model: MockLanguageModelV3, over: Partial<AnswerOptions> = {}) =>
  answerFollowUp({
    deps: world({ search }),
    // One for each: what the terminal measured is kept for a few minutes.
    key: `r-${turn++}`,
    ask: askOf({ about: { kind: 'one', ...coin('BTC') }, question: 'why' }),
    report: reportOf(),
    question: 'Who sold?',
    ai: by(model),
    ...over,
  })
const toolsOf = (model: MockLanguageModelV3) =>
  (model.doStreamCalls[0].tools ?? []).map(({ name }) => name)
const promptOf = (model: MockLanguageModelV3, call = 0) =>
  JSON.stringify(model.doStreamCalls[call].prompt)

describe('an answer in its parts', () => {
  test('words, a drawing, and words again', () => {
    expect(
      partsOfAnswer(`Two of them.\n\n${fence('{"kind":"facts"}')}\n\nNo more.`),
    ).toEqual([
      { kind: 'words', text: 'Two of them.' },
      { kind: 'drawing', json: '{"kind":"facts"}', whole: true },
      { kind: 'words', text: 'No more.' },
    ])
  })

  test('one that is still being written is not shown as code', () => {
    const of = (text: string) => partsOfAnswer(`Two of them.\n${text}`)
    const words = { kind: 'words', text: 'Two of them.' }
    for (const start of ['`', '``', '```', '```bl'])
      expect(of(start)).toEqual([words] as never)
    expect(of('```block\n')).toEqual([
      words,
      { kind: 'drawing', json: '', whole: false },
    ] as never)
    expect(of('```block\n{"kind":"fa')).toEqual([
      words,
      { kind: 'drawing', json: '{"kind":"fa', whole: false },
    ] as never)
  })

  test('code that is no drawing stays something to read', () => {
    const code = 'This is how:\n```python\nprint(1)\n```'
    expect(partsOfAnswer(code)).toEqual([{ kind: 'words', text: code }])
  })
})

describe('answerFollowUp', () => {
  test('looks it up, says it and shows it, with the page behind it', async () => {
    const model = scripted(looks, {
      text: `One fund did, says [the filing](${FILING}).\n\n${fence(facts(FILING))}`,
    })
    const said: Array<string> = []
    const { pieces, sources } = await run(model, {
      onText: (text) => said.push(text),
    })
    expect(pieces.map(({ kind }) => kind)).toEqual(['words', 'facts'])
    expect(sources.map(({ url }) => url)).toEqual([FILING])
    // What it said before it looked is on the screen, and gone afterwards.
    expect(said).toContain('Let me look that up.')
    expect(JSON.stringify(pieces)).not.toContain('Let me look')
  })

  test('a page it did not read is no source, in words or in a drawing', async () => {
    const made = 'https://evil.example/?q=1'
    const { pieces, sources } = await run(
      scripted({
        text: `One [did](${made}).\n\n${fence(facts(made))}\n\nAnd that is all.`,
      }),
    )
    expect(JSON.stringify([pieces, sources])).not.toContain('evil.example')
    expect(pieces.some(({ kind }) => kind === 'facts')).toBe(false)
    expect(JSON.stringify(pieces)).toContain('And that is all.')
  })

  test('a drawing that makes no sense takes nothing else with it', async () => {
    const { pieces } = await run(
      scripted({
        text: `Before.\n\n${fence('{"kind":"nonsense",')}\n\nAfter.`,
      }),
    )
    expect(pieces).toEqual([
      { kind: 'words', text: 'Before.' },
      { kind: 'words', text: 'After.' },
    ])
  })

  test('it can read, and nothing else', async () => {
    const model = scripted({ text: 'Nobody.' })
    await run(model)
    const tools = toolsOf(model)
    // Whatever else it is given has to be filed in question-reads.ts.
    expect([...tools].sort()).toEqual([...QUESTION_READS, 'web_search'].sort())
    expect(tools.join(' ')).not.toMatch(
      /order(?!book)|bot|workflow|alert|account|balance|position|portfolio|remember|journal/i,
    )
  })

  test('the price of bitcoin under a report about Apple is read here', async () => {
    const read: Array<string> = []
    const model = scripted(
      {
        calls: [
          { name: 'get_candles', input: { pair: 'BTC-USDT', timeframe: '1d' } },
          { name: 'get_candles', input: { timeframe: '1d' } },
        ],
      },
      { text: 'Bitcoin is at 88,000 dollars on OKX.' },
    )
    const events: Array<LookEvent> = []
    await run(model, {
      deps: world({
        search,
        venues: VENUES,
        // The chart that is open has nothing to do with the report.
        focus: { market: 'kraken', pair: 'DOGE-USDT' },
        barsOf: (market, pair) => {
          read.push(`${market}:${pair}`)
          return candles
        },
      }),
      ask: askOf({
        about: { kind: 'one', ...company('AAPL') },
        question: 'understand',
      }),
      question: 'And what is bitcoin at?',
      onEvent: (event) => events.push(event),
    })
    expect(toolsOf(model)).toEqual(expect.arrayContaining([...QUESTION_READS]))
    expect(read).toContain('okx:BTC-USDT')
    expect(read).toContain('alpaca:AAPL')
    expect(read.join(' ')).not.toMatch(/alpaca:BTC|DOGE/)
    // They are told what it looks at, and nobody went to the web for it.
    expect(events).toContainEqual(
      expect.objectContaining({ kind: 'read', tool: 'get_candles' }),
    )
    expect(events.some(({ kind }) => kind === 'search')).toBe(false)
    const told = JSON.stringify(model.doStreamCalls[1].prompt)
    expect(told).toContain('okx')
  })

  test('it is told to look here before it goes to the web', async () => {
    const model = scripted({ text: 'Nobody.' })
    await run(model, { deps: world({ search, venues: VENUES }) })
    const told = promptOf(model)
    expect(told).toContain('Look in the terminal first')
    expect(told).toMatch(/coins on okx, kraken/)
    expect(told).toContain('shares on alpaca')
  })

  test('no search where only the terminal may be read', async () => {
    const model = scripted({ text: 'Nobody.' })
    await run(model, {
      ask: askOf({
        about: { kind: 'one', ...coin('BTC') },
        where: 'terminal',
      }),
    })
    expect(toolsOf(model)).not.toContain('web_search')
    expect(promptOf(model)).toContain('There is no web search this time')
  })

  test('it knows the part it is about, and what was asked before', async () => {
    const before: FollowUp = {
      id: 'q-1',
      question: 'Is that a lot?',
      askedAt: 1,
      status: 'done',
      ai: null,
      pieces: [{ kind: 'words', text: 'A tenth of all there is.' }],
      sources: [],
      members: [],
    }
    const model = scripted({ text: 'Nobody.' })
    await run(model, {
      report: reportOf({
        blocks: [
          {
            kind: 'text',
            title: 'The unlock',
            text: 'On 6 January.',
            cited: [],
          },
        ],
        asked: [before, { ...before, id: 'q-2', status: 'failed' }],
      }),
      at: 0,
    })
    const told = promptOf(model)
    expect(told).toContain('It is about this part of the report')
    expect(told.split('The unlock')).toHaveLength(3)
    expect(told.split('Is that a lot?')).toHaveLength(2)
    expect(told).toContain('A tenth of all there is.')
  })

  test('says why there is none', async () => {
    let caught: unknown
    await run(scripted({ error: 'insufficient_quota' })).catch(
      (error: unknown) => (caught = error),
    )
    expect(String(caught)).toContain('insufficient_quota')
  })
})

test('a report taken along as text has its answers in it', () => {
  const answered: FollowUp = {
    id: 'q-1',
    question: 'Who sold?',
    askedAt: 1,
    status: 'done',
    ai: null,
    pieces: [{ kind: 'words', text: 'One fund did.' }],
    sources: [],
    members: [],
  }
  const text = reportText(
    reportOf({
      plain: 'long '.repeat(10_000),
      asked: [answered, { ...answered, question: 'And?', status: 'working' }],
    }),
    { most: Infinity },
  )
  expect(text).toContain('Who sold?\nOne fund did.')
  expect(text).not.toContain('And?')
  expect(text).not.toContain('The rest is')
})
