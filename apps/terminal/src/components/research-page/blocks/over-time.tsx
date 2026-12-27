// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Several things over the same time: prices from one day on, and figures of a page. */
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'

import type { SeriesBlock, VersusBlock } from '@/lib/research/report'
import type { ResearchSource } from '@/lib/research/web'
import { dateText } from '@/lib/format-time'
import { formatMove, moveClass } from '@/lib/format-move'
import { Cites, Column, useWidth, vars } from '@/components/research-page/kit'
import {
  Months,
  Rules,
  Ticks,
  Under,
} from '@/components/research-page/blocks/axes'
import { Notes } from '@/components/research-page/blocks/note'
import {
  Lit,
  Reading,
  Through,
  moveRow,
} from '@/components/research-page/blocks/reading'
import {
  SERIES,
  pathOf,
  shortNumber,
  spread,
  ticksBetween,
  wordsWidth,
} from '@/components/research-page/blocks/plot'

const LEFT = 46
const BOTTOM = 26

/** The names at the ends of the lines, moved apart until each can be read. */
function Ends({
  of,
  left,
  height,
}: {
  of: ReadonlyArray<{
    y: number
    name: string
    colour: string
    value?: string
    tone?: number
    own?: boolean
  }>
  left: number
  height: number
}) {
  const at = spread(
    of.map(({ y }) => y),
    of.some(({ value }) => value) ? 34 : 19,
    12,
    height - 12,
  )
  return of.map(({ name, colour, value, tone, own }, i) => (
    <span
      key={`${i}${name}`}
      className="rs-end"
      data-own={own ? '' : undefined}
      style={{ left, top: at[i], maxWidth: `calc(100% - ${left}px)` }}
    >
      <b>
        <i style={{ background: colour }} aria-hidden />
        <span>{name}</span>
      </b>
      {value ? (
        <small className={tone === undefined ? undefined : moveClass(tone, 0)}>
          {value}
        </small>
      ) : null}
    </span>
  ))
}

/** The place in a line of the last point by then. */
const placeBy = (points: ReadonlyArray<[number, number]>, at: number) => {
  let place = points.length - 1
  while (place > 0 && points[place][0] > at) place--
  return place
}

export function VersusView({
  block: { title, since, rows, notes },
}: {
  block: VersusBlock
}) {
  const { t, i18n } = useTranslation()
  const { language } = i18n
  const plot = useRef<HTMLDivElement>(null)
  const width = useWidth(plot)
  const small = width < 520
  const height = small ? 250 : 340
  // Of a whole group nobody is the one it is about.
  const one = rows.filter(({ own }) => own).length === 1
  const lines = rows.map((row, i) => ({
    ...row,
    own: one && row.own,
    colour: SERIES[i % SERIES.length],
  }))

  const draw = () => {
    if (width === 0) return null
    const right = small ? 78 : 104
    const plotWidth = width - LEFT - right
    const all = rows.flatMap(({ points }) => points.map(([, value]) => value))
    const high = Math.max(0, ...all)
    const low = Math.min(0, ...all)
    const last = Math.max(...rows.map(({ points }) => points.at(-1)![0]))
    const x = (at: number) =>
      LEFT + ((at - since) / (last - since || 1)) * plotWidth
    const y = (value: number) =>
      12 + ((high - value) / (high - low || 1)) * (height - BOTTOM - 24)
    const ticks = ticksBetween(low, high, small ? 4 : 5)
    // The line with the most days is the one the others are read against.
    const days = lines.reduce((a, b) =>
      b.points.length > a.points.length ? b : a,
    ).points
    return (
      <>
        <svg width={width} height={height} aria-hidden>
          <Rules ticks={ticks} y={y} left={LEFT} width={plotWidth} zero />
          {/* The one it is about lies on top. */}
          {[...lines]
            .sort((a, b) => Number(a.own ?? 0) - Number(b.own ?? 0))
            .map(({ symbol, points, colour, own }) => (
              <path
                key={symbol}
                d={pathOf(
                  points.map(([at, value]) => ({ x: x(at), y: y(value) })),
                )}
                fill="none"
                stroke={colour}
                strokeWidth={own ? 3 : 2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ))}
        </svg>
        <Ticks ticks={ticks} y={y} text={(value) => formatMove(value, 0)} />
        <Months
          from={since}
          to={last}
          x={x}
          low={LEFT + 10}
          high={LEFT + plotWidth - 10}
          top={height - 12}
          language={language}
        />
        <Ends
          left={LEFT + plotWidth + 10}
          height={height - BOTTOM}
          of={lines.map(({ symbol, points, colour, own }) => ({
            y: y(points.at(-1)![1]),
            name: symbol,
            colour,
            own,
            value: formatMove(points.at(-1)![1], 0),
            tone: points.at(-1)![1],
          }))}
        />
        <Reading
          title={title}
          width={width}
          places={days.map(([at]) => ({ x: x(at) }))}
          read={(i) => ({
            title: dateText(days[i][0], language),
            rows: lines
              .map(({ symbol, points, colour }) => {
                const [, value] = points[placeBy(points, days[i][0])]
                return {
                  ...moveRow(value, { name: symbol, colour }),
                  of: value,
                }
              })
              .sort((a, b) => b.of - a.of),
          })}
        >
          {(i) => (
            <Through
              x={x(days[i][0])}
              width={width}
              height={height - BOTTOM}
              dots={lines.map(({ points, colour }) => ({
                y: y(points[placeBy(points, days[i][0])][1]),
                colour,
              }))}
            />
          )}
        </Reading>
      </>
    )
  }

  return (
    <Column
      title={title}
      aside={t('researchPage.block.since', { day: dateText(since, language) })}
    >
      <div ref={plot} className="rs-plot" style={{ height }}>
        {draw()}
      </div>
      <Notes notes={notes} />
    </Column>
  )
}

/** A figure that is not there leaves a hole, and no line across it. */
function piecesOf(
  values: ReadonlyArray<number | null>,
  from: number,
  to: number,
): Array<Array<{ i: number; value: number }>> {
  const pieces: Array<Array<{ i: number; value: number }>> = [[]]
  for (let i = from; i <= to; i++) {
    const value = values[i]
    if (value === null) pieces.push([])
    else pieces.at(-1)!.push({ i, value })
  }
  return pieces.filter((piece) => piece.length > 0)
}

export function SeriesView({
  block: { as, title, unit, labels, expected, rows, cited },
  sources,
}: {
  block: SeriesBlock
  sources: ReadonlyArray<ResearchSource>
}) {
  const { t, i18n } = useTranslation()
  const { language } = i18n
  const plot = useRef<HTMLDivElement>(null)
  const width = useWidth(plot)
  const small = width < 520
  const height = small ? 250 : 320
  const stacked = as === 'stack'
  // Lines carry their names at their ends. Columns have no end, and a phone
  // has no room beside them: there the names stand above.
  const above = rows.length > 1 && (stacked || small)
  const figure = (value: number) => shortNumber(value, language)
  const colour = (i: number) => SERIES[i % SERIES.length]
  /** The place of the last figure that is not a forecast. */
  const known = labels.length - 1 - expected
  const isAhead = (i: number) => i > known
  const totals = labels.map((_, i) =>
    rows.reduce((sum, { values }) => sum + (values[i] ?? 0), 0),
  )

  const draw = () => {
    if (width === 0) return null
    const names = Math.max(...rows.map(({ name }) => wordsWidth(name, 172)))
    const right = above || rows.length < 2 ? 14 : Math.min(names + 30, 200)
    const plotWidth = width - LEFT - right
    const all = stacked
      ? totals
      : rows.flatMap(({ values }) => values.filter((value) => value !== null))
    const high = Math.max(0, ...all)
    const low = Math.min(...all)
    // Columns start at nothing. Lines may start where they are.
    const floor = stacked
      ? 0
      : low > 0 && low > high * 0.6
        ? low * 0.98
        : Math.min(0, low)
    const y = (value: number) =>
      22 + ((high - value) / (high - floor || 1)) * (height - BOTTOM - 28)
    const step = plotWidth / labels.length
    const x = (i: number) => LEFT + (i + 0.5) * step
    const ticks = ticksBetween(floor, high, 4)
    const wide = Math.min(46, step * 0.62)
    // As many words under it as there is room for, the last one always.
    const every = Math.ceil(labels.length / Math.max(2, plotWidth / 58))
    return (
      <>
        <svg width={width} height={height} aria-hidden>
          <Rules ticks={ticks} y={y} left={LEFT} width={plotWidth} zero />
          {stacked
            ? labels.map((_, i) => {
                let under = 0
                return (
                  <g key={i} opacity={isAhead(i) ? 0.5 : 1}>
                    {rows.map(({ name, values }, row) => {
                      const value = values[i] ?? 0
                      if (!(value > 0)) return null
                      const top = y(under + value)
                      const tall = y(under) - top
                      under += value
                      return (
                        <rect
                          key={name}
                          x={x(i) - wide / 2}
                          y={top + (row < rows.length - 1 ? 1 : 0)}
                          width={wide}
                          height={Math.max(1, tall - (row > 0 ? 2 : 1))}
                          rx={Math.min(4, tall / 3)}
                          fill={colour(row)}
                        />
                      )
                    })}
                  </g>
                )
              })
            : rows.map(({ name, values }, row) => (
                <g
                  key={name}
                  fill="none"
                  stroke={colour(row)}
                  strokeWidth={row === 0 ? 3 : 2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                >
                  {piecesOf(values, 0, known).map((piece) => (
                    <path
                      key={piece[0].i}
                      d={pathOf(
                        piece.map(({ i, value }) => ({ x: x(i), y: y(value) })),
                      )}
                    />
                  ))}
                  {piecesOf(values, Math.max(0, known), labels.length - 1).map(
                    (piece) =>
                      piece.length > 1 ? (
                        <path
                          key={piece[0].i}
                          strokeDasharray="2 6"
                          d={pathOf(
                            piece.map(({ i, value }) => ({
                              x: x(i),
                              y: y(value),
                            })),
                          )}
                        />
                      ) : null,
                  )}
                  {/* One figure with nothing on either side has no line. */}
                  {values.map((value, i) =>
                    value !== null && labels.length <= 14 ? (
                      <circle
                        key={i}
                        cx={x(i)}
                        cy={y(value)}
                        r={4.5}
                        fill={isAhead(i) ? 'var(--card)' : colour(row)}
                        stroke={isAhead(i) ? colour(row) : 'var(--card)'}
                        strokeWidth={2}
                      />
                    ) : null,
                  )}
                </g>
              ))}
        </svg>
        <Ticks ticks={ticks} y={y} text={figure} />
        {labels.map((label, i) =>
          (labels.length - 1 - i) % every === 0 ? (
            <Under key={i} at={x(i)} top={height - 12}>
              {label}
            </Under>
          ) : null,
        )}
        {stacked && step > 34
          ? totals.map((total, i) => (
              <span
                key={i}
                className="rs-total"
                style={{ left: x(i), top: y(total) - 11 }}
              >
                {figure(total)}
              </span>
            ))
          : null}
        {!above && rows.length > 1 ? (
          <Ends
            left={LEFT + plotWidth + 6}
            height={height - BOTTOM}
            of={rows.flatMap(({ name, values }, row) => {
              const end = values.filter((value) => value !== null).at(-1)
              return end === undefined
                ? []
                : [{ y: y(end), name, colour: colour(row), own: row === 0 }]
            })}
          />
        ) : null}
        <Reading
          title={title}
          width={width}
          places={labels.map((_, i) => ({ x: x(i) }))}
          read={(i) => ({
            title: isAhead(i)
              ? `${labels[i]}, ${t('researchPage.block.expected')}`
              : labels[i],
            rows: [
              ...rows.flatMap(({ name, values }, row) => {
                const value = values[i]
                return value === null
                  ? []
                  : [{ name, colour: colour(row), value: figure(value) }]
              }),
              ...(stacked
                ? [
                    {
                      name: t('researchPage.block.all'),
                      value: figure(totals[i]),
                    },
                  ]
                : []),
            ],
          })}
        >
          {(i) =>
            stacked ? (
              <Lit
                x={x(i) - step / 2}
                wide={step}
                width={width}
                height={height - BOTTOM}
              />
            ) : (
              <Through
                x={x(i)}
                width={width}
                height={height - BOTTOM}
                dots={rows.flatMap(({ values }, row) => {
                  const value = values[i]
                  return value === null
                    ? []
                    : [{ y: y(value), colour: colour(row) }]
                })}
              />
            )
          }
        </Reading>
      </>
    )
  }

  return (
    <Column title={title} aside={unit}>
      {above ? (
        <p className="rs-keys" data-square="">
          {rows.map(({ name }, i) => (
            <span key={name}>
              <i style={vars({ '--key-colour': colour(i) })} />
              {name}
            </span>
          ))}
        </p>
      ) : null}
      <div ref={plot} className="rs-plot" style={{ height }}>
        {draw()}
      </div>
      {expected > 0 ? (
        <p className="rs-foot mt-2">
          {t('researchPage.block.ahead', { from: labels[known + 1] })}
        </p>
      ) : null}
      <Cites cited={cited} sources={sources} />
    </Column>
  )
}
