// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The figures behind a block, as tables: what somebody would type into a
 * spreadsheet while looking at it. The report keeps more than it draws, so
 * these are the figures themselves and not what was read off the drawing.
 */
import type { TFunction } from 'i18next'

import type { ReportBlock } from '@/lib/research/report'
import type { Cell, DataTable, Is } from '@/lib/office/table'
import { dateText } from '@/lib/format-time'
import { SERIES } from '@/lib/office/table'
import { blockName } from '@/components/research-page/report-block'
import { dollars } from '@/components/research-page/words'

export type InWords = { t: TFunction; language: string }

/** What a page counts in. A percent is one of a whole, unless it says so. */
const isOf = (unit: string): Is => (unit.trim() === '%' ? 'share' : 'number')

/** The unit says what a figure is. Without one, the title does. */
const headOf = (unit: string, title: string): string =>
  unit && unit.trim() !== '%' ? unit : title

const MUTED = 'A8A29A'

/**
 * Figures that a page wrote as words. They become numbers only when nobody
 * could read them another way: 46.000 is forty-six or forty-six thousand.
 */
const PLAIN = /^[+\-−]?\d+(?:[.,](?:\d{1,2}|\d{4,}))?\s?%?$/
export function asFigures(
  cells: ReadonlyArray<string>,
): { is: Is; values: Array<Cell> } | null {
  const said = cells.map((cell) => cell.trim())
  const known = said.filter((cell) => !/^[-–—]?$/.test(cell))
  if (known.length === 0 || !known.every((cell) => PLAIN.test(cell)))
    return null
  const percents = known.filter((cell) => cell.endsWith('%')).length
  if (percents > 0 && percents < known.length) return null
  return {
    is: percents > 0 ? 'share' : 'number',
    values: said.map((cell) =>
      known.includes(cell)
        ? Number(cell.replace(/\s?%$/, '').replace(',', '.').replace('−', '-'))
        : null,
    ),
  }
}

/** The days of several lines under each other, with room where one has none. */
function byDay(
  rows: ReadonlyArray<ReadonlyArray<[at: number, value: number]>>,
): Array<Array<Cell>> {
  const all = new Map<number, Array<Cell>>()
  rows.forEach((points, i) => {
    for (const [at, value] of points) {
      const row = all.get(at) ?? rows.map(() => null)
      row[i] = value
      all.set(at, row)
    }
  })
  return [...all]
    .sort(([a], [b]) => a - b)
    .map(([at, values]) => [at, ...values])
}

function staysAbove(
  start: number,
  steps: ReadonlyArray<{ value: number }>,
): boolean {
  let level = start
  return start >= 0 && steps.every(({ value }) => (level += value) >= 0)
}

const DAY = 86_400_000

/** Names of coins are written by whoever made them, and some fill a page. */
export const cutTo = (name: string, most: number): string =>
  [...name].length > most
    ? `${[...name]
        .slice(0, most - 1)
        .join('')
        .trim()}…`
    : name

/**
 * How this language shortens a million. An axis counts in thousands of
 * thousands, so there is none where they count in ten thousands.
 */
function millionWord(language: string): string | undefined {
  const parts = new Intl.NumberFormat(language, {
    notation: 'compact',
  }).formatToParts(7_000_000)
  const figure = parts.find(({ type }) => type === 'integer')?.value
  const word = parts.find(({ type }) => type === 'compact')?.value
  return figure === '7' ? word : undefined
}

/** Every table of a block. The first is the one that was drawn. */
export function tablesOf(block: ReportBlock, words: InWords): Array<DataTable> {
  const million = millionWord(words.language)
  return figuresOf(block, words).map((table) =>
    table.chart ? { ...table, chart: { ...table.chart, million } } : table,
  )
}

function figuresOf(
  block: ReportBlock,
  { t, language }: InWords,
): Array<DataTable> {
  const title = blockName(t, block)
  const day = { name: t('researchPage.save.day'), is: 'day' as Is }
  const text = (name: string) => ({ name, is: 'text' as Is })
  const name = text(t('researchPage.save.name'))
  const symbol = text(t('researchPage.save.symbol'))
  const what = text(t('researchPage.save.what'))
  const note = text(t('researchPage.save.note'))
  const said = (at: number) => dateText(at, language)

  switch (block.kind) {
    case 'chart': {
      const { bars, averages, top, bottom, frame } = block
      const days = /[dwM]$/.test(frame)
      const after = 7
      return [
        {
          title,
          columns: [
            { ...day, is: days ? 'day' : 'time' },
            { name: t('researchPage.save.open'), is: 'price' },
            { name: t('researchPage.save.high'), is: 'price' },
            { name: t('researchPage.save.low'), is: 'price' },
            { name: t('researchPage.save.close'), is: 'price' },
            { name: t('researchPage.block.traded'), is: 'number' },
            { name: t('researchPage.save.top'), is: 'price' },
            { name: t('researchPage.save.bottom'), is: 'price' },
            ...averages.map((average) => ({
              name: t('researchPage.block.average', { days: average.days }),
              is: 'price',
            })),
          ],
          rows: bars.map((bar, i) => [
            ...bar,
            top,
            bottom,
            ...averages.map(({ values }) => values[i] ?? null),
          ]),
          chart: {
            kind: 'line',
            along: 0,
            series: [
              { column: 4, color: '231E19', width: 1.75 },
              ...averages.map((_, i) => ({
                column: after + 1 + i,
                color: SERIES[i + 1],
                width: 1.25,
              })),
              { column: 6, color: SERIES[0], dashed: true, width: 1.25 },
              { column: after, color: SERIES[0], dashed: true, width: 1.25 },
            ],
            // Prices far from zero, and a scale that begins there says nothing.
            close: true,
          },
        },
      ]
    }

    case 'bars': {
      const { unit, values } = block
      const ahead = values.some(({ expected }) => expected)
      const is = isOf(unit)
      return [
        {
          title,
          columns: [
            text(t('researchPage.save.label')),
            { name: headOf(unit, title), is },
            ...(ahead ? [{ name: t('researchPage.block.expected'), is }] : []),
          ],
          rows: values.map(({ label, value, expected }) =>
            ahead
              ? [label, expected ? null : value, expected ? value : null]
              : [label, value],
          ),
          chart: {
            kind: 'columns',
            over: ahead,
            along: 0,
            series: [
              { column: 1, color: SERIES[0] },
              ...(ahead ? [{ column: 2, color: '8CC7D2' }] : []),
            ],
            labels: values.length <= 14,
          },
        },
      ]
    }

    case 'split':
      return [
        {
          title,
          columns: [
            name,
            { name: headOf(block.unit, title), is: isOf(block.unit) },
            note,
          ],
          rows: [...block.parts]
            .sort((a, b) => b.value - a.value)
            .map((part) => [part.name, part.value, part.note]),
          chart: {
            kind: 'bars',
            along: 0,
            series: [{ column: 1 }],
            labels: true,
          },
        },
      ]

    case 'line':
      return [
        {
          title,
          columns: [day, { name: t('researchPage.save.close'), is: 'price' }],
          rows: block.closes.map(([at, close]) => [at, close]),
          chart: {
            kind: 'line',
            along: 0,
            series: [{ column: 1 }],
            close: true,
          },
        },
        ...(block.events.length > 0
          ? [
              {
                title: `${title}: ${t('researchPage.save.events')}`,
                columns: [
                  day,
                  { name: t('researchPage.save.close'), is: 'price' as Is },
                  what,
                  note,
                ],
                rows: block.events.map((event) => [
                  event.at,
                  event.price,
                  event.title,
                  event.text,
                ]),
              },
            ]
          : []),
      ]

    // The small drawing beside a claim has figures too, when it is bars.
    case 'claims':
      return block.sides.flatMap(({ claims }) =>
        claims.flatMap(({ title: claim, figure }) =>
          figure?.kind === 'bars'
            ? [
                {
                  title: claim,
                  columns: [
                    text(t('researchPage.save.label')),
                    {
                      name: t('researchPage.save.value'),
                      is: 'number',
                    },
                  ],
                  rows: figure.values.map(({ label, value }) => [label, value]),
                  chart: {
                    kind: 'columns' as const,
                    along: 0,
                    series: [{ column: 1 }],
                    labels: true,
                  },
                },
              ]
            : [],
        ),
      )

    case 'flow': {
      const { centre, payers, suppliers } = block
      const side = (rows: typeof payers, way: string) =>
        rows.map((one) => [one.name, one.symbol ?? '', way, one.note])
      return [
        {
          title,
          columns: [name, symbol, text(t('researchPage.save.way')), note],
          rows: [
            ...side(payers, t('researchPage.block.payers', centre)),
            ...side(suppliers, t('researchPage.block.suppliers', centre)),
          ],
        },
      ]
    }

    case 'moves':
      return [
        {
          title,
          columns: [
            name,
            symbol,
            {
              name: t('researchPage.block.since', { day: said(block.since) }),
              is: 'percent',
            },
          ],
          rows: [...block.rows]
            .sort((a, b) => b.percent - a.percent)
            .map((row) => [row.name, row.symbol, row.percent]),
          chart: {
            kind: 'bars',
            along: 0,
            series: [{ column: 2 }],
            signed: true,
            labels: true,
          },
        },
      ]

    case 'rank': {
      const { by, rows } = block
      const figures: Array<{
        name: string
        is: Is
        of: (row: (typeof rows)[number]) => Cell
      }> =
        by === 'recovered'
          ? [
              {
                name: t('researchPage.block.fell'),
                is: 'percent',
                of: ({ before }) => before ?? null,
              },
              {
                name: t('researchPage.block.then'),
                is: 'percent',
                of: ({ before = 0, value }) => before * (1 - value / 100),
              },
            ]
          : by === 'traded'
            ? [
                {
                  name: `${t('researchPage.block.tradedNow')} ($)`,
                  is: 'number',
                  of: ({ value }) => Math.round(value),
                },
                {
                  name: `${t('researchPage.block.tradedBefore')} ($)`,
                  is: 'number',
                  of: ({ before }) =>
                    before === undefined ? null : Math.round(before),
                },
              ]
            : [
                {
                  name: t('researchPage.block.together'),
                  is: 'number',
                  of: ({ value }) => Number(value.toFixed(2)),
                },
              ]
      return [
        {
          title,
          columns: [
            name,
            symbol,
            ...figures.map(({ name: says, is }) => ({ name: says, is })),
          ],
          rows: rows.map((row) => [
            row.name,
            row.symbol,
            ...figures.map(({ of }) => of(row)),
          ]),
          chart: {
            kind: 'bars',
            along: 1,
            series: figures.map((_, i) => ({
              column: 2 + i,
              // What it was before stands behind what it is now.
              ...(figures.length > 1 && i === (by === 'recovered' ? 0 : 1)
                ? { color: MUTED }
                : { color: SERIES[0] }),
            })),
          },
        },
      ]
    }

    case 'story':
      return [
        {
          title,
          columns: [
            day,
            { name: headOf(block.unit, title), is: 'price' },
            what,
            note,
          ],
          rows: block.points.map((point) => [
            point.at,
            point.price,
            point.label,
            point.note,
          ]),
          chart: { kind: 'line', along: 0, series: [{ column: 1 }] },
        },
      ]

    case 'timeline':
      return [
        {
          title,
          columns: [
            text(t('researchPage.save.when')),
            what,
            note,
            text(t('researchPage.save.value')),
          ],
          rows: block.rows.map((row) => [
            row.when,
            row.title,
            row.text,
            row.value ?? '',
          ]),
        },
      ]

    case 'finds':
      return [
        {
          title,
          columns: [
            symbol,
            name,
            text(t('researchPage.save.network')),
            text(t('researchPage.save.address')),
            { name: `${t('researchPage.block.inPool')} ($)`, is: 'number' },
            { name: `${t('researchPage.block.worth')} ($)`, is: 'number' },
            { name: t('researchPage.block.tradesDay'), is: 'number' },
            { name: t('researchPage.block.sinceMonth'), is: 'day' },
          ],
          rows: block.found.map((one) => [
            cutTo(one.symbol, 40),
            cutTo(one.name, 80),
            one.chain,
            one.address,
            Math.round(one.poolUsd),
            one.worthUsd === null ? null : Math.round(one.worthUsd),
            one.tradesDay,
            one.since,
          ]),
        },
      ]

    case 'facts':
      return [
        {
          title,
          columns: [
            text(t('researchPage.save.label')),
            text(t('researchPage.save.value')),
            note,
          ],
          rows: block.facts.map((fact) => [fact.label, fact.value, fact.text]),
        },
      ]

    case 'table': {
      const columns = block.columns.map((column, i) => {
        const cells = block.rows.map((row) => row.cells.at(i) ?? '')
        const figures = asFigures(cells)
        return {
          name: column,
          is: figures?.is ?? 'text',
          values: figures?.values ?? cells,
        }
      })
      return [
        {
          title,
          columns: [
            name,
            ...columns.map((one) => ({ name: one.name, is: one.is })),
          ],
          rows: block.rows.map((row, i) => [
            row.name,
            ...columns.map(({ values }) => values[i]),
          ]),
        },
      ]
    }

    case 'odds': {
      const judged = block.rows.some(({ worth }) => worth !== undefined)
      return [
        {
          title,
          columns: [
            text(t('researchPage.block.outcome')),
            { name: t('researchPage.block.price'), is: 'share' },
            ...(judged
              ? [{ name: t('researchPage.block.says'), is: 'share' as Is }]
              : []),
          ],
          rows: block.rows.map((row) => [
            row.name,
            row.price * 100,
            ...(judged
              ? [row.worth === undefined ? null : row.worth * 100]
              : []),
          ]),
          chart: {
            kind: 'bars',
            along: 0,
            series: judged
              ? [
                  { column: 1, color: SERIES[0] },
                  { column: 2, color: MUTED },
                ]
              : [{ column: 1 }],
            labels: true,
          },
        },
      ]
    }

    case 'versus':
      return [
        {
          title,
          columns: [
            day,
            ...block.rows.map((row) => ({
              name: row.name,
              is: 'percent',
            })),
          ],
          rows: byDay(block.rows.map(({ points }) => points)),
          chart: {
            kind: 'line',
            along: 0,
            series: block.rows.map(({ own }, i) => ({
              column: i + 1,
              width: own ? 2.5 : 1.5,
            })),
          },
        },
      ]

    case 'months': {
      const month = new Intl.DateTimeFormat(language, {
        month: 'short',
        timeZone: 'UTC',
      })
      const sizes = block.years
        .flatMap(({ months }) => months.flatMap((move) => move ?? []))
        .map(Math.abs)
        .sort((a, b) => a - b)
      return [
        {
          title,
          columns: [
            text(t('researchPage.block.year')),
            ...Array.from({ length: 12 }, (_, i) => ({
              name: month.format(Date.UTC(2024, i, 15)),
              is: 'percent',
            })),
            { name: t('researchPage.save.wholeYear'), is: 'percent' },
          ],
          rows: block.years.map(({ year, months, all }) => [
            String(year),
            ...Array.from({ length: 12 }, (_, i) => months.at(i) ?? null),
            all,
          ]),
          // One wild month must not pale the rest.
          heat: {
            from: 1,
            to: 12,
            most: Math.max(1, sizes.at(Math.floor(sizes.length * 0.9)) ?? 1),
          },
        },
      ]
    }

    case 'falls':
      return [
        {
          title,
          columns: [
            day,
            { name: t('researchPage.block.under'), is: 'percent' },
          ],
          rows: block.under.map(([at, percent]) => [at, percent]),
          chart: {
            kind: 'area',
            along: 0,
            series: [{ column: 1, color: 'C4303B' }],
          },
        },
        {
          title: `${title}: ${t('researchPage.save.deepest')}`,
          columns: [
            { name: t('researchPage.block.fell'), is: 'percent' },
            { name: t('researchPage.block.from'), is: 'day' },
            { name: t('researchPage.block.lowest'), is: 'day' },
            { name: t('researchPage.block.again'), is: 'day' },
          ],
          rows: block.falls.map(({ percent, from, low, back }) => [
            percent,
            from,
            low,
            back,
          ]),
        },
      ]

    case 'matrix':
      return [
        {
          title,
          columns: [
            symbol,
            ...block.rows.map((row) => ({
              name: row.symbol,
              is: 'number',
            })),
          ],
          rows: block.rows.map((row, i) => [
            row.symbol,
            ...block.rows.map((_, j) => {
              const value = i === j ? 1 : block.values[i][j]
              return value === null ? null : Number(value.toFixed(2))
            }),
          ]),
          heat: { from: 1, to: block.rows.length, most: 1 },
        },
      ]

    case 'after': {
      const { rows, start, steps } = block
      const count = Math.max(...rows.map(({ path }) => path.length))
      const STEP = {
        days: 'researchPage.block.twoDays',
        week: 'researchPage.block.week',
        month: 'researchPage.block.month',
      } as const
      const several = rows.length > 1
      return [
        {
          title,
          columns: [
            { name: t('researchPage.save.daysAfter'), is: 'number' },
            ...(several
              ? [{ name: t('researchPage.block.mean'), is: 'percent' as Is }]
              : []),
            ...rows.map(({ at }) => ({ name: said(at), is: 'percent' })),
          ],
          rows: Array.from({ length: count }, (_, i) => {
            const paths = rows.map(({ path }) => path.at(i) ?? null)
            const known = paths.filter((move) => move !== null)
            return [
              i - start,
              ...(several
                ? [known.reduce((sum, move) => sum + move, 0) / known.length]
                : []),
              ...paths,
            ]
          }),
          chart: {
            kind: 'line',
            along: 0,
            across: t('researchPage.save.daysAfter'),
            series: [
              ...rows.map((_, i) => ({
                column: i + (several ? 2 : 1),
                width: several ? 1 : 2.25,
                color: several ? 'C2BDB6' : SERIES[0],
              })),
              ...(several
                ? [{ column: 1, width: 2.75, color: SERIES[0] }]
                : []),
            ],
          },
        },
        {
          title: `${title}: ${t('researchPage.save.after')}`,
          columns: [
            { name: t('researchPage.block.theDay'), is: 'day' },
            what,
            ...steps.map(({ is }) => ({
              name: t(STEP[is]),
              is: 'percent',
            })),
          ],
          rows: rows.map(({ at, text: happened, path }) => [
            at,
            happened,
            ...steps.map(({ bars }) => path.at(start + bars) ?? null),
          ]),
        },
      ]
    }

    case 'swings':
      return [
        {
          title,
          columns: [
            { name: t('researchPage.save.atLeast'), is: 'percent' },
            { name: t('researchPage.save.lessThan'), is: 'percent' },
            { name: t('researchPage.save.days'), is: 'number' },
          ],
          rows: block.bars.map(({ from, days }) => [
            from,
            from + block.width,
            days,
          ]),
          chart: {
            kind: 'columns',
            along: 0,
            series: [{ column: 2 }],
            // How far it went down is red, and how far up is green.
            colors: Object.fromEntries(
              block.bars.map(({ from }, i) => [
                i,
                from + block.width / 2 < 0 ? 'C4303B' : '008C53',
              ]),
            ),
          },
        },
      ]

    case 'profile':
      return [
        {
          title,
          columns: [
            text(t('researchPage.save.prices')),
            { name: t('researchPage.block.traded'), is: 'share' },
            { name: t('researchPage.save.low'), is: 'price' },
            { name: t('researchPage.save.high'), is: 'price' },
          ],
          // The highest on top, as beside a chart.
          rows: [...block.shelves].reverse().map(({ low, high, share }) => [
            t('researchPage.block.span', {
              low: dollars(low).replace('$', ''),
              high: dollars(high).replace('$', ''),
            }),
            share * 100,
            low,
            high,
          ]),
          chart: {
            kind: 'bars',
            along: 0,
            series: [{ column: 1, color: MUTED }],
            labels: true,
            // Where seven tenths of it changed hands.
            colors: Object.fromEntries(
              [...block.shelves]
                .reverse()
                .flatMap(({ low, high }, i) =>
                  low >= block.most[0] - (high - low) / 2 &&
                  high <= block.most[1] + (high - low) / 2
                    ? [[i, SERIES[0]]]
                    : [],
                ),
            ),
          },
        },
        {
          title: `${title}: ${t('researchPage.save.close')}`,
          columns: [day, { name: t('researchPage.save.close'), is: 'price' }],
          rows: block.closes.map(([at, close]) => [at, close]),
        },
      ]

    case 'series': {
      const { labels, expected, rows, unit, as } = block
      return [
        {
          title,
          columns: [
            text(unit && unit !== '%' ? unit : t('researchPage.save.label')),
            ...rows.map((row) => ({ name: row.name, is: isOf(unit) })),
          ],
          rows: labels.map((label, i) => [
            i >= labels.length - expected
              ? `${label}, ${t('researchPage.block.expected')}`
              : label,
            ...rows.map(({ values }) => values.at(i) ?? null),
          ]),
          chart: {
            kind: as === 'stack' ? 'stack' : 'line',
            along: 0,
            series: rows.map((_, i) => ({ column: i + 1, width: 2 })),
          },
        },
      ]
    }

    case 'bridge': {
      const { start, steps, end, unit } = block
      return [
        {
          title,
          columns: [
            text(t('researchPage.save.label')),
            { name: headOf(unit, title), is: isOf(unit) },
          ],
          rows: [
            [start.label, start.value],
            ...steps.map(({ label, value, rest }) => [
              rest ? t('researchPage.block.rest') : label,
              value,
            ]),
            [end.label, end.value],
          ],
          // Steps stand on what is left of the figure before them, and below
          // zero there is nothing to stand on.
          chart: staysAbove(start.value, steps)
            ? { kind: 'steps', along: 0, series: [{ column: 1 }] }
            : {
                kind: 'columns',
                along: 0,
                series: [{ column: 1 }],
                signed: true,
                labels: true,
              },
        },
      ]
    }

    case 'dots':
      return [
        {
          title,
          columns: [
            name,
            { name: block.across, is: 'number' },
            { name: block.up, is: 'number' },
          ],
          rows: block.points.map(({ name: who, x, y }) => [who, x, y]),
          chart: {
            kind: 'dots',
            along: 1,
            names: 0,
            series: [{ column: 2, color: '69625B' }],
            across: block.across,
            up: block.up,
            colors: Object.fromEntries(
              block.points.flatMap(({ own }, i) =>
                own ? [[i, SERIES[0]]] : [],
              ),
            ),
          },
        },
      ]

    case 'ranges': {
      const has = (key: 'before' | 'middle' | 'own') =>
        block.rows.some((row) => row[key] !== undefined)
      const figures = (
        [
          ['before', 'researchPage.block.lastTime'],
          ['low', 'researchPage.save.lowest'],
          ['middle', 'researchPage.block.middle'],
          ['high', 'researchPage.save.highest'],
          ['own', 'researchPage.block.ownWord'],
        ] as const
      ).filter(([key]) => key === 'low' || key === 'high' || has(key))
      return [
        {
          title,
          columns: [
            name,
            text(t('researchPage.save.unit')),
            ...figures.map(([, head]) => ({ name: t(head), is: 'number' })),
          ],
          rows: block.rows.map((row) => [
            row.name,
            row.unit,
            ...figures.map(([key]) => row[key] ?? null),
          ]),
        },
      ]
    }

    case 'tiles': {
      const moved = block.parts.some(({ percent }) => percent !== undefined)
      return [
        {
          title,
          columns: [
            name,
            symbol,
            { name: headOf(block.unit, title), is: isOf(block.unit) },
            ...(moved
              ? [{ name: t('researchPage.block.month30'), is: 'percent' as Is }]
              : []),
          ],
          rows: [...block.parts]
            .sort((a, b) => b.value - a.value)
            .map((part) => [
              part.name,
              part.symbol ?? '',
              part.value,
              ...(moved ? [part.percent ?? null] : []),
            ]),
          chart: {
            kind: 'bars',
            along: 0,
            series: [{ column: 2 }],
            labels: true,
          },
        },
      ]
    }

    case 'quotes':
      return [
        {
          title,
          columns: [
            text(t('researchPage.save.who')),
            text(t('researchPage.save.role')),
            day,
            text(t('researchPage.save.said')),
            text(t('researchPage.save.page')),
          ],
          rows: block.said.map(({ who, role, at, quote, from }) => [
            who,
            role,
            at ?? null,
            quote,
            from,
          ]),
        },
      ]

    // Words, and nothing to put in a cell.
    case 'text':
    case 'cases':
      return []
  }
}

/** Kept with a day of its own, so that a file of 3 January says so. */
export const fileDay = (at: number): string =>
  new Date(at - new Date(at).getTimezoneOffset() * (DAY / 1440))
    .toISOString()
    .slice(0, 10)
