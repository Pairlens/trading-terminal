// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** A model may say what it likes. This is what of it reaches the page. */
import { describe, expect, test } from 'bun:test'

import { buildReport } from '../build-report'
import { readDraft } from '../draft'
import { reportText } from '../report-text'
import { Library } from '../web'
import { TODAY, askOf, coin, company, wave } from './fixtures'
import type { ResearchAsk } from '../ask'
import type { Evidence } from '../evidence'

const PAGE = 'https://sec.example/filing'
const SENTENCE = 'Two customers made up 39% of its sales in the quarter.'

const library = new Library()
library.add([
  { url: PAGE, title: 'The filing', excerpt: `It says: ${SENTENCE} More.` },
])

const evidence: Evidence = {
  name: 'SOL',
  facts: [],
  news: [],
  charts: [{ pair: 'SOL-USDT', frame: '1d', candles: wave(120, 50, 70) }],
}

async function build(fields: object, ask: ResearchAsk = askOf()) {
  const draft = await readDraft(
    JSON.stringify({ headline: 'Almost', summary: 'Soon.', ...fields }),
  )
  return buildReport(draft!, {
    ask,
    evidence,
    library,
    around: [],
    now: TODAY + 3_600_000,
  })
}

const claims = (...sources: Array<unknown>) => ({
  blocks: [
    {
      kind: 'claims',
      sides: [
        {
          title: 'For',
          claims: [
            {
              title: 'Few customers',
              text: 'x',
              figure: { kind: 'number', value: '39%', label: 'of sales' },
              sources,
            },
          ],
        },
      ],
    },
  ],
})

async function claimWith(...sources: Array<unknown>) {
  const { report } = await build(claims(...sources))
  const [block] = report.blocks
  return block.kind === 'claims' ? block.sides[0].claims[0] : null
}

describe('who says so', () => {
  test('only a page that was read, and a quote that is in it', async () => {
    expect((await claimWith({ from: PAGE, quote: SENTENCE }))?.cited).toEqual([
      { from: PAGE, quote: SENTENCE },
    ])
    expect(
      (
        await claimWith({
          from: PAGE,
          quote: 'Two customers made up 93% of its sales in the quarter.',
        })
      )?.cited,
    ).toEqual([{ from: PAGE }])
  })

  test('a claim without one stays as a sentence, and loses its drawing', async () => {
    const claim = await claimWith('https://evil.example/x')
    expect(claim?.title).toBe('Few customers')
    expect(claim?.cited).toEqual([])
    expect(claim?.figure).toBeUndefined()
    expect((await claimWith('terminal'))?.figure).toBeDefined()
  })

  test('of figures that stand alone, only those somebody measured', async () => {
    const fact = (label: string, from?: string) => ({
      label,
      value: '1',
      sources: from ? [from] : undefined,
    })
    const facts = async (...list: Array<object>) =>
      (await build({ blocks: [{ kind: 'facts', facts: list }] })).report.blocks
    const [block] = await facts(
      fact('Read', PAGE),
      fact('Measured', 'terminal'),
      fact('Remembered'),
      fact('Made up', 'https://evil.example'),
    )
    expect(
      block.kind === 'facts' && block.facts.map(({ label }) => label),
    ).toEqual(['Read', 'Measured'])
    expect(await facts(fact('Remembered'))).toEqual([])
  })

  test('a figure without a page is left out', async () => {
    const bars = (from: string) => ({
      blocks: [
        {
          kind: 'bars',
          title: 'Sales',
          values: [
            { label: 'Jul', value: 1 },
            { label: 'Oct', value: 2 },
          ],
          sources: [from],
        },
      ],
    })
    expect((await build(bars(PAGE))).report.blocks).toHaveLength(1)
    expect(
      (await build(bars('https://evil.example'))).report.blocks,
    ).toHaveLength(0)
  })
})

describe('the box and the last day', () => {
  test('are one and the same', async () => {
    const { report, good } = await build({
      good: { above: 64, below: 52 },
      blocks: [
        {
          kind: 'chart',
          top: 70,
          bottom: 50,
          labels: { above: 'On', below: 'Over' },
        },
      ],
    })
    const [chart] = report.blocks
    expect(chart.kind === 'chart' && [chart.top, chart.bottom]).toEqual([
      good.price!.above!,
      good.price!.below!,
    ])
    expect(good.price).toMatchObject({ pair: 'SOL-USDT', frame: '1d' })
  })

  test('a group has no price that could end it', async () => {
    const { report, good } = await build(
      { good: { above: 64 } },
      askOf({
        about: { kind: 'group', name: 'Mine', members: [coin('A'), coin('B')] },
        question: 'recovered',
      }),
    )
    expect(good.price).toBeUndefined()
    expect(report.price).toBeNull()
    expect(report.members.map(({ name }) => name)).toEqual(['A', 'B'])
  })
})

describe('where to go from here', () => {
  test('only what can be asked, and not what was just answered', async () => {
    const { report } = await build(
      {
        next: [
          { about: 'same', question: 'why' },
          { about: 'same', question: 'why' },
          { about: 'same', question: 'chart' },
          { about: 'same', question: 'story' },
          { about: 'same', question: 'own', words: 'Who sells SOL right now?' },
        ],
      },
      askOf({ where: 'official' }),
    )
    expect(report.next.map(({ question }) => question)).toEqual(['why', 'own'])
    // It goes on reading where they said it should.
    expect(report.next.every(({ where }) => where === 'official')).toBe(true)
  })

  test('something the report names is asked about as itself', async () => {
    const { report } = await build(
      { next: [{ about: 'tsm', question: 'understand' }] },
      askOf({
        about: {
          kind: 'group',
          name: 'Chips',
          members: [company('NVDA'), company('TSM')],
        },
        question: 'common',
      }),
    )
    expect(report.next[0].about).toEqual({ kind: 'one', ...company('TSM') })
  })

  test('days that are over are not days to know', async () => {
    const { report } = await build({
      dates: [
        { day: '2027-01-27', text: 'The Fed decides' },
        { day: '2026-12-31', text: 'The year ends' },
        { day: '2026-10-01', text: 'It listed' },
      ],
    })
    expect(report.dates.map(({ text }) => text)).toEqual([
      'The year ends',
      'The Fed decides',
    ])
  })
})

test('what it names is written down as what it is', async () => {
  const { report } = await build({
    named: [
      { symbol: 'CCL', name: 'Carnival', is: 'stock' },
      { symbol: 'GLD', name: 'GLD', is: 'fund' },
      { symbol: '$sol', name: 'Solana', is: 'coin' },
      { symbol: 'XAU', name: 'Gold', is: 'commodity' },
      { symbol: 'AIR.PA', name: 'Airbus', is: 'stock' },
    ],
    blocks: [{ kind: 'text', title: 'Why', text: 'Because.' }],
  })
  expect(report.named).toEqual([
    { symbol: 'CCL', name: 'Carnival', is: 'stock' },
    { symbol: 'GLD', name: 'GLD', is: 'stock' },
    { symbol: 'SOL', name: 'Solana', is: 'coin' },
  ])
})

test('a report as text has everything a question about it needs', async () => {
  const { report } = await build({
    ...claims({ from: PAGE }),
    checks: ['Did it close above 63?'],
    missing: ['Who the two are.'],
    dates: [{ day: '2027-01-27', text: 'The Fed decides' }],
  })
  const text = reportText(report)
  for (const words of [
    '# Almost',
    `Few customers. x (${PAGE})`,
    'Did it close above 63?',
    'Who the two are.',
    '2027-01-27: The Fed decides',
  ])
    expect(text).toContain(words)
  expect(
    reportText({ ...report, plain: 'word '.repeat(9_000) }).length,
  ).toBeLessThan(14_200)
})
