// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { strFromU8, unzipSync } from 'fflate'
import { createInstance } from 'i18next'

import de from '../../../../locales/de/translation.json'
import en from '../../../../locales/en/translation.json'
import { fileNameOf } from '../../use-save'
import { documentOf, paperOf } from '../document'
import { footStyle, footText } from '../foot'
import { LOGO_DRAWING, LOGO_PICTURE, LOGO_SHAPE } from '../logo'
import { reportAsExcel, reportAsWord } from '../make'
import { markdownParts } from '../markdown'
import { asFigures, tablesOf } from '../tables'
import { reportTables, workbookOf } from '../workbook'
import type { ReportBlock } from '@/lib/research/report'
import type { Exported } from '../document'
import {
  PAGE,
  QUOTE,
  builtOf,
  kinds,
} from '@/lib/research/__tests__/every-block'
import {
  DAY,
  TODAY,
  askOf,
  company,
  entryOf,
  reportOf,
} from '@/lib/research/__tests__/fixtures'

const i18n = createInstance()
await i18n.init({
  lng: 'en',
  resources: { en: { translation: en }, de: { translation: de } },
  interpolation: { escapeValue: false },
})
const words = { t: i18n.t, language: 'en' }

const OTHER = 'https://news.example/story'
const blocks = await Promise.all(kinds.map(builtOf))
const from: Exported = {
  entry: entryOf({
    ask: askOf({ about: { kind: 'one', ...company('NVDA') } }),
    headline: 'It earns more',
  }),
  report: reportOf({
    headline: 'It earns more',
    blocks,
    sources: [
      { url: PAGE, title: 'A filing', quote: QUOTE },
      { url: OTHER, title: 'A story' },
    ],
    asked: [
      {
        id: 'f-1',
        question: 'And what does it owe?',
        askedAt: TODAY + DAY,
        finishedAt: TODAY + DAY,
        status: 'done',
        ai: null,
        pieces: [{ kind: 'words', text: `It owes a lot [1](${OTHER}).` }],
        sources: [],
        members: [],
      },
      {
        id: 'f-2',
        question: 'And this one?',
        askedAt: TODAY + DAY,
        status: 'working',
        ai: null,
        pieces: [],
        sources: [],
        members: [],
      },
    ],
  }),
  ...words,
  venue: undefined,
  at: new Date(TODAY),
}

/** Every word of a file, whatever it is wrapped in. */
const wordsIn = (value: unknown): string => JSON.stringify(value)

describe('the figures behind a block', () => {
  test.each(blocks.map((block) => [block.kind, block] as const))(
    '%s: every row has a cell for every column',
    (kind, block) => {
      const tables = tablesOf(block, words)
      // Words have no figures behind them.
      const wordy = ['text', 'cases', 'story', 'claims']
      if (!wordy.includes(kind)) expect(tables.length).toBeGreaterThan(0)
      for (const { title, columns, rows, chart } of tables) {
        expect(title).toBeTruthy()
        expect(rows.length).toBeGreaterThan(0)
        for (const row of rows) {
          expect(row.length).toBe(columns.length)
          row.forEach((cell, i) => {
            if (typeof cell === 'number') {
              expect(Number.isFinite(cell)).toBe(true)
              expect(columns[i].is).not.toBe('text')
            }
            if (typeof cell === 'string')
              expect(cell).not.toMatch(/undefined|NaN|\[object/)
          })
        }
        for (const { column } of chart?.series ?? [])
          expect(columns[column]).toBeDefined()
        // Every heading is in the reader's language and none of them a key.
        for (const { name } of columns) expect(name).not.toContain('.save.')
      }
    },
  )

  test('a bridge that goes under zero is not drawn as steps', () => {
    const bridge = (steps: Array<number>) =>
      tablesOf(
        {
          kind: 'bridge',
          title: 'From one year to the next',
          unit: '$B',
          start: { label: '2025', value: 4 },
          steps: steps.map((value, i) => ({ label: `${i}`, value })),
          end: { label: '2026', value: 4 + steps.reduce((a, b) => a + b, 0) },
          cited: [],
        } as unknown as ReportBlock,
        words,
      )[0].chart?.kind
    expect(bridge([3, -2])).toBe('steps')
    expect(bridge([-6, 3])).toBe('columns')
  })
})

describe('figures a page wrote as words', () => {
  test('become numbers when they can only be read one way', () => {
    expect(asFigures(['12', '−3', '4,5'])).toEqual({
      is: 'number',
      values: [12, -3, 4.5],
    })
    expect(asFigures(['12%', '-', '4.5 %'])).toEqual({
      is: 'share',
      values: [12, null, 4.5],
    })
  })

  test('stay words otherwise', () => {
    // Forty-six, or forty-six thousand.
    expect(asFigures(['46.000', '12'])).toBeNull()
    expect(asFigures(['12%', '12'])).toBeNull()
    // A share class, a model and a price are no numbers.
    for (const word of ['A5', 'H100', '€5', '$12B', '2026-12-26'])
      expect(asFigures([word])).toBeNull()
  })
})

describe('the document and the paper', () => {
  const doc = documentOf(from)
  const paper = paperOf(from)

  test('no kind of block is left out', () => {
    expect(
      paper.parts.flatMap((part) =>
        part.is === 'block' ? part.block.kind : [],
      ),
    ).toEqual(kinds)
    const said = wordsIn(doc.parts)
    for (const block of blocks)
      if ('title' in block && block.title) expect(said).toContain(block.title)
    expect(said).not.toMatch(/undefined|NaN|\[object|researchPage\./)
  })

  test('its pages have the same numbers in both, and each is listed once', () => {
    const listed = doc.parts.filter((part) => part.is === 'source')
    expect(listed.length).toBe(2)
    expect(paper.parts.filter((part) => part.is === 'source')).toEqual(listed)
    const first = paper.numberOf(PAGE)!
    expect(listed[first - 1].mark).toContain(`${first}`)
    expect(wordsIn(listed[first - 1])).toContain(QUOTE)
    expect(paper.numberOf('https://nobody.example')).toBeUndefined()
  })

  test('what was asked comes with its answer, and an open question waits', () => {
    const said = wordsIn(doc.parts)
    expect(said).toContain('And what does it owe?')
    expect(said).toContain('It owes a lot')
    expect(said).not.toContain('And this one?')
  })

  test('it ends on what a report is not', () => {
    expect(doc.parts.at(-1)).toEqual({
      is: 'quiet',
      text: en.researchPage.report.legal,
    })
  })
})

describe('text in markdown', () => {
  const link = (url: string) =>
    url === PAGE ? { text: '1', to: 'page-1', raised: true } : undefined

  test('keeps its shape', () => {
    expect(
      markdownParts('## Debt\n\nIt **owes**.\n\n- One\n- Two', link).map(
        ({ is }) => is,
      ),
    ).toEqual(['subheading', 'text', 'bullet', 'bullet'])
  })

  test('leads only to pages that were read, and loads no picture', () => {
    const said = wordsIn(
      markdownParts(
        `So [it says](${PAGE}), [not this](javascript:alert(1)) or [that](https://nobody.example) ![x](https://spy.example/x.png)`,
        link,
      ),
    )
    expect(said).toContain('page-1')
    expect(said).toContain('not this')
    expect(said).not.toMatch(/javascript:|nobody\.example|spy\.example/)
  })
})

describe('the workbook', () => {
  test('has a sheet for each table, and a line in front for each', () => {
    const { tables, front } = workbookOf(from)
    expect(tables).toEqual(reportTables(from))
    expect(front!.lines.filter(({ sheet }) => sheet !== undefined).length).toBe(
      tables.length,
    )
  })
})

describe('the foot of a page', () => {
  const under = (headline: string, language = 'en') =>
    footText(from.entry, { ...from.report, headline }, language)

  test('says which report, and of which day', () => {
    expect(under('It earns\n more')).toBe('It earns more  ·  December 26, 2026')
    // The logo, this and the number of the page are one line.
    expect([...under('A long one '.repeat(20))].length).toBeLessThan(100)
    expect([...under('比特币'.repeat(40), 'zh')].length).toBeLessThan(45)
  })

  test('a headline cannot leave its place in the style sheet', () => {
    const style = footStyle(
      '"; } } body { display: none } /* \\ </style>\u2028',
    )
    const said = style.replace(/url\("[^"]*"\)/, '').split('\n')[1]
    expect(said.match(/"/g)!.length).toBe(2)
    const inside = said.slice(said.indexOf('"') + 1, said.lastIndexOf('"'))
    expect(inside).not.toMatch(/[;{}<>*\u2028]|\\(?![\da-f]+ )/)
  })

  test('wears the logo as it is drawn today', async () => {
    // Drawn anew by scripts/generate-brand-icons.ts.
    const master = await Bun.file(
      `${import.meta.dir}/../../../../../../../packages/design-system/logo/logo-on-paper.svg`,
    ).text()
    const shapes = (svg: string) =>
      [...svg.matchAll(/ (?:d|points|fill|stroke)="([^"]*)"/g)].map(
        ([, shape]) => shape,
      )
    expect(shapes(LOGO_DRAWING)).toEqual(shapes(master))
    const png = Buffer.from(LOGO_PICTURE, 'base64')
    expect(png.subarray(1, 4).toString()).toBe('PNG')
    expect(png.readUInt32BE(16) / png.readUInt32BE(20)).toBeCloseTo(
      LOGO_SHAPE,
      2,
    )
  })
})

describe('the files', () => {
  const partsIn = (bytes: Uint8Array) =>
    Object.entries(unzipSync(bytes))
      .filter(([name]) => name.endsWith('.xml'))
      .map(([, xml]) => strFromU8(xml))
      .join('\n')

  test.each([
    ['Word', reportAsWord],
    ['Excel', reportAsExcel],
  ])('%s is made of every kind of block at once', (_, make) => {
    const said = partsIn(make(from).bytes)
    expect(said).toContain('It earns more')
    expect(said).not.toMatch(/undefined|NaN|\[object|researchPage\./)
    // A formula would be one that a stranger wrote.
    expect(said).not.toMatch(/<f>=?HYPERLINK/)
  })

  test.each([
    ['Word', reportAsWord, 'word'],
    ['Excel', reportAsExcel, 'xl'],
  ])(
    '%s has the logo, and says on every page what it is',
    (_, make, folder) => {
      const { bytes } = make(from)
      expect(Object.keys(unzipSync(bytes))).toContain(
        `${folder}/media/logo.png`,
      )
      expect(partsIn(bytes)).toContain('It earns more  ·  December 26, 2026')
    },
  )

  test('are called after the question, on every system', () => {
    const name = (over: Parameters<typeof askOf>[0], part?: string) =>
      fileNameOf(entryOf({ ask: askOf(over) }), i18n.t, 'en', part)
    const nvda = { about: { kind: 'one' as const, ...company('NVDA') } }
    expect(name(nvda)).toMatch(/NVDA.*, 2026-12-26$/)
    expect(name(nvda, 'Sales/quarter: "all"')).not.toMatch(/[\\/:*?"<>|]/)
    const long = { about: { kind: 'topic' as const, words: 'x'.repeat(300) } }
    expect(name(long).length).toBeLessThan(80)
    expect(
      name({ about: { kind: 'topic', words: '..' }, question: 'own' }),
    ).not.toMatch(/^\./)
  })
})
