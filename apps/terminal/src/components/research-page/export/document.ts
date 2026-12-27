// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A report as a document somebody can send on: read without the terminal,
 * months later, by people who never opened it. So days have their year, a
 * claim has the number of its page, and what the pages said word for word
 * stands with them at the end.
 */
import { markdownParts } from './markdown'
import { cutTo, tablesOf } from './tables'
import type { TFunction } from 'i18next'

import type { Doc, DocCell, DocPart, Line, Words } from '@/lib/office/docx'
import type { DataTable } from '@/lib/office/table'
import type {
  Cited,
  Claim,
  FlowSide,
  FollowUp,
  ReportBlock,
  ResearchReport,
} from '@/lib/research/report'
import type { ResearchSource } from '@/lib/research/web'
import type { ResearchEntry } from '@/stores/research-store'
import { formatMove } from '@/lib/format-move'
import { INK, QUIET, heatOf } from '@/lib/office/table'
import { keepKnownLinks } from '@/lib/research/known-links'
import { formatCompactUsd } from '@/lib/format-price'
import { hostOf } from '@/components/research-page/kit'
import { blockName } from '@/components/research-page/report-block'
import {
  aboutName,
  aiText,
  askTitle,
  dollars,
  goodSentence,
  isAllItSays,
  outReason,
  priceText,
} from '@/components/research-page/words'

export type Exported = {
  entry: ResearchEntry
  report: ResearchReport
  t: TFunction
  language: string
  /** The exchange its prices are from, by its name. */
  venue?: string
  at: Date
}

/** A day that is still clear next year. */
export const wholeDay = (at: number, language: string): string =>
  new Intl.DateTimeFormat(language, { dateStyle: 'long' }).format(at)

// ── What stands above it ─────────────────────────────────────────────

/** What it is about, when it was written, from how much, and by whom. */
export function metaText({ entry, report, t, language, venue }: Exported) {
  const { ask, ai, price } = entry
  const { about } = ask
  const name = aboutName(about)
  return [
    isAllItSays(ask) ? '' : venue ? `${name}, ${venue}` : name,
    t('researchPage.report.on', {
      day: wholeDay(entry.finishedAt ?? entry.askedAt, language),
    }),
    price && about.kind === 'one'
      ? t('researchPage.report.at', {
          price: priceText(about.ref, price.value),
        })
      : '',
    report.sources.length > 0
      ? t('researchPage.report.pages', { count: report.sources.length })
      : '',
    ai ? aiText(t, ai, language) : '',
  ].filter(Boolean)
}

/** How long it holds, or since when it does not. */
export function goodLines({ entry, t, language }: Exported): Array<string> {
  const { good, out } = entry
  if (out)
    return [
      t('researchPage.out.on', { day: wholeDay(out.at, language) }),
      outReason(t, entry),
    ].filter(Boolean)
  if (!good) return []
  const { price, day, event } = good
  const figure = (value: number | undefined) =>
    price && value !== undefined ? priceText(price.ref, value) : ''
  return [
    goodSentence(t, good, {
      day: wholeDay(day, language),
      above: figure(price?.above),
      below: figure(price?.below),
    }),
    good.because === 'event' && event
      ? t('researchPage.good.eventOn', { day: wholeDay(day, language), event })
      : '',
  ].filter(Boolean)
}

// ── Where it is from ─────────────────────────────────────────────────

/** Every page once, in the order of the report's own list. */
class Pages {
  readonly all: Array<ResearchSource>
  private readonly quotes = new Map<string, Set<string>>()

  constructor({ sources, asked = [] }: ResearchReport) {
    const seen = new Set<string>()
    this.all = [...sources, ...asked.flatMap((one) => one.sources)].filter(
      ({ url }) => !seen.has(url) && seen.add(url),
    )
  }

  numberOf(url: string): number | undefined {
    return this.all.findIndex((page) => page.url === url) + 1 || undefined
  }

  /** The small number after what it says, and a way to the page. */
  link(url: string): Words | undefined {
    const n = this.numberOf(url)
    return n ? { text: ` ${n}`, to: `page${n}`, raised: true } : undefined
  }

  cite(cited: ReadonlyArray<Cited> = []): Array<Words> {
    for (const { from, quote } of cited)
      if (quote)
        this.quotes.set(from, (this.quotes.get(from) ?? new Set()).add(quote))
    const numbers = [...new Set(cited.map(({ from }) => from))].flatMap(
      (from) => this.link(from) ?? [],
    )
    return numbers
  }

  list({ t, language }: Exported): Array<DocPart> {
    return this.all.map(({ url, title, publishDate }, i): DocPart => {
      const at = publishDate ? Date.parse(publishDate) : NaN
      const rest = [
        hostOf(url),
        Number.isNaN(at) ? '' : wholeDay(at, language),
      ].filter(Boolean)
      const said = [...(this.quotes.get(url) ?? [])]
      return {
        is: 'source',
        mark: `page${i + 1}`,
        text: [
          { text: title || url, link: url },
          { text: `  ${rest.join(', ')}`, color: QUIET },
          ...(said.length > 0
            ? [
                {
                  text: `\n${t('researchPage.report.quote')}: `,
                  color: QUIET,
                },
                { text: said.map((quote) => `“${quote}”`).join(' ') },
              ]
            : []),
        ],
      }
    })
  }
}

// ── The blocks ───────────────────────────────────────────────────────

const bold = (text: string): Words => ({ text, bold: true })
const quiet = (text: string): Words => ({ text, color: QUIET })
const right = (text: Line): DocCell => ({ text, align: 'right' })

/** `Title. The text.` as one bullet. */
const titled = (title: string, text: string): Line => [
  bold(title),
  { text: text ? `. ${text}` : '' },
]

const chartOf = (tables: ReadonlyArray<DataTable>, i = 0): Array<DocPart> => {
  const table = tables.at(i)
  return table?.chart ? [{ is: 'chart', table }] : []
}

/** The figure beside a claim, for a reader who sees no drawing. */
function smallFigure({ figure }: Claim): string {
  switch (figure?.kind) {
    case 'number':
      return `${figure.value} ${figure.label}`
    case 'step':
      return `${figure.from} → ${figure.to}`
    case 'bars':
      return figure.values
        .map(({ label, value }) => `${label}: ${value}`)
        .join(', ')
    default:
      return ''
  }
}

function blockParts(
  block: ReportBlock,
  { t, language, entry }: Exported,
  pages: Pages,
): Array<DocPart> {
  const { about } = entry.ask
  const tables = tablesOf(block, { t, language })
  const chart = chartOf(tables)
  const day = (at: number) => wholeDay(at, language)
  const move = (percent: number | null | undefined): string =>
    percent === null || percent === undefined ? '' : formatMove(percent, 1)
  const price = (value: number): string =>
    about.kind === 'one' ? priceText(about.ref, value) : dollars(value)
  const head = (cited?: ReadonlyArray<Cited>): DocPart => ({
    is: 'heading',
    text: [{ text: blockName(t, block) }, ...pages.cite(cited)],
  })

  switch (block.kind) {
    case 'chart':
      return [
        head(),
        ...chart,
        ...(
          [
            [
              t('researchPage.block.above', { price: price(block.top) }),
              block.above,
            ],
            [
              t('researchPage.block.below', { price: price(block.bottom) }),
              block.below,
            ],
            ...(entry.good ? [[day(entry.good.day), block.onDay]] : []),
          ] as Array<[string, string]>
        )
          .filter(([, text]) => text)
          .map(([title, text]): DocPart => ({
            is: 'bullet',
            text: [bold(`${title}: `), { text }],
          })),
      ]

    case 'line':
      return [
        head(),
        ...chart,
        {
          is: 'table',
          widths: [2, 1.3, 6],
          rows: block.events.map((event) => [
            { text: day(event.at) },
            right(price(event.price)),
            { text: titled(event.title, event.text) },
          ]),
        },
      ]

    case 'claims':
      return block.sides.flatMap(({ title, claims }): Array<DocPart> => [
        { is: 'heading', text: title },
        ...claims.flatMap((claim): Array<DocPart> => {
          const figure = smallFigure(claim)
          return [
            { is: 'subheading', text: claim.title },
            {
              is: 'text',
              text: [
                { text: claim.text },
                ...pages.cite(claim.cited),
                ...(figure ? [quiet(`\n${figure}`)] : []),
              ],
            },
          ]
        }),
      ])

    case 'flow': {
      const { centre, payers, suppliers, note, cited } = block
      const side = (title: string, rows: FlowSide): Array<DocPart> =>
        rows.length > 0
          ? [
              { is: 'subheading', text: title },
              {
                is: 'table',
                widths: [3, 6],
                rows: rows.map((one) => [
                  { text: [bold(one.name)] },
                  { text: one.note },
                ]),
              },
            ]
          : []
      return [
        head(cited),
        { is: 'text', text: note },
        ...side(t('researchPage.block.payers', centre), payers),
        ...side(t('researchPage.block.suppliers', centre), suppliers),
      ]
    }

    case 'moves':
    case 'versus':
      return [
        head(),
        {
          is: 'aside',
          text: t('researchPage.block.since', { day: day(block.since) }),
        },
        ...chart,
        ...block.notes.map(({ title, text }): DocPart => ({
          is: 'bullet',
          text: titled(title, text),
        })),
      ]

    case 'story':
      return [
        head(block.cited),
        ...chart,
        {
          is: 'table',
          widths: [2, 1.6, 6],
          rows: block.points.map((point) => [
            { text: day(point.at) },
            right(`${point.price} ${block.unit}`),
            { text: titled(point.label, point.note) },
          ]),
        },
      ]

    case 'timeline':
      return [
        head(),
        {
          is: 'table',
          widths: [2, 6, 1.6],
          rows: block.rows.map((row) => [
            { text: row.when },
            {
              text: [
                bold(row.title),
                { text: row.text ? `. ${row.text}` : '' },
                ...pages.cite(row.cited),
              ],
            },
            right(row.value ?? ''),
          ]),
        },
      ]

    case 'finds': {
      const symbols = new Map(
        block.found.map((one) => [`${one.chain}:${one.address}`, one]),
      )
      return [
        head(),
        ...block.picks.flatMap(({ chain, address, text }): Array<DocPart> => {
          const one = symbols.get(`${chain}:${address}`)
          return one
            ? [
                {
                  is: 'bullet',
                  text: [
                    bold(`${cutTo(one.symbol, 14)} (${one.chain}): `),
                    { text },
                  ],
                },
              ]
            : []
        }),
        {
          is: 'table',
          widths: [2, 3, 2, 2, 2],
          head: [
            t('researchPage.save.symbol'),
            t('researchPage.save.name'),
            t('researchPage.save.network'),
            t('researchPage.block.inPool'),
            t('researchPage.block.tradesDay'),
          ],
          rows: block.found
            .slice(0, 20)
            .map((one) => [
              { text: [bold(cutTo(one.symbol, 14))] },
              { text: cutTo(one.name, 32) },
              { text: one.chain },
              right(formatCompactUsd(one.poolUsd)),
              right(one.tradesDay.toLocaleString(language)),
            ]),
        },
      ]
    }

    case 'facts':
      return [
        head(),
        {
          is: 'table',
          widths: [3, 2.2, 5],
          rows: block.facts.map((fact) => [
            { text: fact.label },
            { text: [bold(fact.value)] },
            { text: [{ text: fact.text }, ...pages.cite(fact.cited)] },
          ]),
        },
      ]

    case 'text':
      return [
        head(block.cited),
        ...block.text
          .split(/\n{2,}/)
          .map((text): DocPart => ({ is: 'text', text })),
      ]

    case 'table':
      return [
        head(block.cited),
        {
          is: 'table',
          widths: [2.4, ...block.columns.map(() => 2)],
          head: ['', ...block.columns],
          rows: block.rows.map((row) => [
            { text: [bold(row.name)] },
            ...block.columns.map((_, i) => ({ text: row.cells.at(i) ?? '' })),
          ]),
        },
      ]

    case 'months': {
      const [table] = tables
      return [
        head(),
        { is: 'aside', text: '%' },
        {
          is: 'table',
          dense: true,
          widths: [1.1, ...Array.from({ length: 12 }, () => 1), 1.25],
          head: table.columns.map(({ name }, i) => (i === 0 ? '' : name)),
          rows: [...block.years].reverse().map(({ year, months, all }) => [
            { text: [bold(String(year))] },
            ...Array.from({ length: 12 }, (_, i): DocCell => {
              const percent = months.at(i) ?? null
              return percent === null
                ? { text: '', align: 'center' }
                : {
                    text: move(percent).replace('%', ''),
                    align: 'center',
                    fill: heatOf(percent, table.heat?.most ?? 1),
                  }
            }),
            { text: [bold(move(all).replace('%', ''))], align: 'right' },
          ]),
        },
      ]
    }

    case 'falls':
      return [
        head(),
        { is: 'aside', text: t('researchPage.block.under') },
        ...chart,
        {
          is: 'table',
          head: [
            t('researchPage.block.fell'),
            t('researchPage.block.from'),
            t('researchPage.block.lowest'),
            t('researchPage.block.again'),
          ],
          rows: block.falls.map(({ percent, from, low, back }) => [
            { text: [bold(move(percent))] },
            { text: day(from) },
            { text: day(low) },
            {
              text: back === null ? t('researchPage.block.notYet') : day(back),
            },
          ]),
        },
      ]

    case 'matrix':
      return [
        head(),
        {
          is: 'table',
          dense: block.rows.length > 6,
          head: ['', ...block.rows.map(({ symbol }) => symbol)],
          rows: block.rows.map(({ symbol }, i) => [
            { text: [bold(symbol)] },
            ...block.rows.map((_, j): DocCell => {
              const value = i === j ? null : block.values[i][j]
              return value === null
                ? { text: '', align: 'center' }
                : {
                    text: value.toFixed(2),
                    align: 'center',
                    fill: heatOf(value, 1),
                  }
            }),
          ]),
        },
        { is: 'quiet', text: t('researchPage.block.matrixNote') },
      ]

    case 'after': {
      const [, table] = tables
      const { rows, steps, start } = block
      return [
        head(),
        ...chart,
        {
          is: 'table',
          widths: [5, ...steps.map(() => 1.6)],
          head: [
            t('researchPage.block.theDay'),
            ...table.columns.slice(2).map(({ name }) => name),
          ],
          rows: [
            ...rows.map(({ at, text, path }) => [
              { text: [bold(day(at)), { text: `. ${text}` }] },
              ...steps.map(({ bars }) => right(move(path.at(start + bars)))),
            ]),
            [
              { text: [quiet(t('researchPage.block.rose'))] },
              ...steps.map(({ bars }) => {
                const known = rows.flatMap(
                  ({ path }) => path.at(start + bars) ?? [],
                )
                const up = known.filter((percent) => percent > 0).length
                return right([quiet(`${up}/${known.length}`)])
              }),
            ],
          ],
        },
      ]
    }

    case 'swings': {
      const [low, high] = block.usual
      return [
        head(),
        ...chart,
        {
          is: 'bullet',
          text: [
            bold(
              `${t('researchPage.block.span', { low: move(low), high: move(high) })}: `,
            ),
            { text: t('researchPage.block.usual') },
          ],
        },
        {
          is: 'bullet',
          text: [
            bold(`${move(block.last)}: `),
            { text: t('researchPage.block.lastDay') },
          ],
        },
      ]
    }

    case 'profile': {
      const span = (low: number, high: number) =>
        t('researchPage.block.span', { low: price(low), high: price(high) })
      const busiest = block.shelves.reduce((a, b) =>
        b.share > a.share ? b : a,
      )
      return [
        head(),
        ...chart,
        {
          is: 'bullet',
          text: [
            bold(`${span(...block.most)}: `),
            { text: t('researchPage.block.mostTraded') },
          ],
        },
        {
          is: 'bullet',
          text: [
            bold(`${span(busiest.low, busiest.high)}: `),
            { text: t('researchPage.block.busiest') },
          ],
        },
      ]
    }

    case 'bars':
    case 'series':
    case 'bridge':
    case 'tiles':
    case 'split':
      return [
        head(block.cited),
        ...(block.unit ? [{ is: 'aside', text: block.unit } as const] : []),
        ...chart,
      ]

    case 'dots':
      return [head(block.cited), ...chart]
    case 'rank':
    case 'odds':
      return [head(), ...chart]

    case 'ranges': {
      const [table] = tables
      const figure = (value: number | undefined) =>
        value === undefined ? '' : value.toLocaleString(language)
      return [
        head(block.cited),
        {
          is: 'table',
          widths: table.columns.map((_, i) => (i === 0 ? 2.6 : 1.6)),
          head: ['', ...table.columns.slice(1).map(({ name }) => name)],
          rows: table.rows.map((row) =>
            row.map((cell, i) =>
              i === 0
                ? { text: [bold(String(cell))] }
                : i === 1
                  ? { text: String(cell) }
                  : right(figure(typeof cell === 'number' ? cell : undefined)),
            ),
          ),
        },
      ]
    }

    case 'quotes':
      return [
        head(),
        ...block.said.flatMap(({ who, role, at, quote, from }) => [
          { is: 'quote', text: `“${quote}”` } as const,
          {
            is: 'quiet',
            text: [
              { text: who, bold: true, color: INK },
              {
                text: ['', role, at === undefined ? '' : day(at)]
                  .filter((one, i) => i === 0 || one)
                  .join(', '),
              },
              ...pages.cite([{ from }]),
            ],
          } as const,
        ]),
      ]

    case 'cases':
      return [
        head(),
        ...block.cases.flatMap(
          ({ title, text, needs, sign }): Array<DocPart> => [
            { is: 'subheading', text: title },
            { is: 'text', text },
            ...needs.map((need, i): DocPart => ({
              is: 'bullet',
              text:
                i === 0
                  ? [
                      quiet(`${t('researchPage.block.needs')}: `),
                      { text: need },
                    ]
                  : need,
            })),
            ...(sign
              ? [
                  {
                    is: 'bullet',
                    text: [
                      quiet(`${t('researchPage.block.sign')}: `),
                      { text: sign },
                    ],
                  } as const,
                ]
              : []),
          ],
        ),
      ]
  }
}

// ── All of it ────────────────────────────────────────────────────────

const answered = ({ asked = [] }: ResearchReport): Array<FollowUp> =>
  asked.filter(({ status }) => status === 'done')

/** These read and print on another size of paper. */
const LETTER = /^(?:en(?:-US|-CA)?|es-(?:MX|CO|CL|VE|419)|fil)$/

/**
 * What stands on it from top to bottom. A block is up to whoever asks: Word
 * gets paragraphs and a chart, paper gets the drawing itself.
 */
function partsOf<T>(
  from: Exported,
  pages: Pages,
  blockOf: (block: ReportBlock, answer: boolean) => ReadonlyArray<DocPart | T>,
): Array<DocPart | T> {
  const { entry, report, t, language } = from
  const link = (url: string) => pages.link(url)
  const known = (text: string) =>
    markdownParts(keepKnownLinks(text, pages.all), link)
  const list = (title: string, lines: ReadonlyArray<string>): Array<DocPart> =>
    lines.length > 0
      ? [
          { is: 'heading', text: title },
          ...lines.map((text): DocPart => ({ is: 'bullet', text })),
        ]
      : []
  const STATE = {
    still: 'researchPage.report.still',
    gone: 'researchPage.report.gone_claim',
    new: 'researchPage.report.new_claim',
  } as const
  const good = goodLines(from)

  return [
    { is: 'over', text: askTitle(t, entry.ask, language) },
    { is: 'title', text: report.headline },
    { is: 'lead', text: report.summary },
    { is: 'quiet', text: metaText(from).join('  ·  ') },
    ...(good.length > 0 ? [{ is: 'box', lines: good } as const] : []),
    ...(report.careful
      ? [
          {
            is: 'box',
            lines: [t('researchPage.report.careful'), report.careful],
          } as const,
        ]
      : []),
    ...(report.compared
      ? [
          {
            is: 'heading',
            text: t('researchPage.report.compared'),
          } as const,
          {
            is: 'table',
            widths: [6, 2],
            rows: report.compared.map(({ state, claim, text }) => [
              { text: titled(claim, text) },
              right([bold(t(STATE[state]))]),
            ]),
          } as const,
        ]
      : []),
    ...report.blocks.flatMap((block) => blockOf(block, false)),
    ...(report.plain ? known(report.plain) : []),
    ...(answered(report).length > 0
      ? [{ is: 'heading', text: t('researchPage.save.asked') } as const]
      : []),
    ...answered(report).flatMap(({ question, pieces }): Array<DocPart | T> => [
      { is: 'subheading', text: question },
      ...pieces.flatMap((piece) =>
        piece.kind === 'words' ? known(piece.text) : blockOf(piece, true),
      ),
    ]),
    ...(report.dates.length > 0
      ? [
          { is: 'heading', text: t('researchPage.report.dates') } as const,
          {
            is: 'table',
            widths: [2, 6],
            rows: report.dates.map((one) => [
              { text: [bold(wholeDay(one.at, language))] },
              { text: one.text },
            ]),
          } as const,
        ]
      : []),
    ...list(t('researchPage.report.missing'), report.missing),
    ...(pages.all.length > 0
      ? [
          {
            is: 'heading',
            text: t('researchPage.report.sources', { count: pages.all.length }),
          } as const,
          ...pages.list(from),
        ]
      : []),
    { is: 'quiet', text: t('researchPage.report.legal') },
  ]
}

export function documentOf(from: Exported): Doc {
  const { entry, report, language, at } = from
  const pages = new Pages(report)
  return {
    title: report.headline,
    at,
    language: entry.language || language,
    paper: LETTER.test(language) ? 'letter' : 'a4',
    parts: partsOf<never>(from, pages, (block, answer) => {
      const parts = blockParts(block, from, pages)
      // Under its question, and not a chapter of the report.
      return answer
        ? parts.map((part) =>
            part.is === 'heading'
              ? { ...part, is: 'subheading' as const }
              : part,
          )
        : parts
    }),
    foot: `Pairlens  ·  ${wholeDay(entry.finishedAt ?? entry.askedAt, language)}`,
  }
}

export type PaperPart = DocPart | { is: 'block'; block: ReportBlock }

/** The same for a printer, with the blocks as they are on the screen. */
export function paperOf(from: Exported): {
  parts: Array<PaperPart>
  /** The number of a page in the list at the end. */
  numberOf: (url: string) => number | undefined
} {
  const pages = new Pages(from.report)
  return {
    parts: partsOf<PaperPart>(from, pages, (block) => {
      // For what it cites: the list at the end says it word for word.
      blockParts(block, from, pages)
      return [{ is: 'block', block }]
    }),
    numberOf: (url) => pages.numberOf(url),
  }
}
