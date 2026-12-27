// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Many of them in one picture: who moves with whom, who stands where, who is how large. */
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'

import type { AskInstrument } from '@/lib/research/ask'
import type { DotsBlock, MatrixBlock, TilesBlock } from '@/lib/research/report'
import type { ResearchSource } from '@/lib/research/web'
import { formatMove } from '@/lib/format-move'
import { Cites, Column, useWidth, vars } from '@/components/research-page/kit'
import { SymbolMark } from '@/components/research-page/thing'
import { Rules, Ticks, Under } from '@/components/research-page/blocks/axes'
import { Reading, moveRow } from '@/components/research-page/blocks/reading'
import {
  decadesBetween,
  inDays,
  placeNotes,
  shortNumber,
  ticksBetween,
  tilesIn,
  wordsWidth,
} from '@/components/research-page/blocks/plot'

type Members = ReadonlyArray<AskInstrument>
type Sources = ReadonlyArray<ResearchSource>

export function MatrixView({
  block: { title, rows, values, days },
  members,
}: {
  block: MatrixBlock
  members: Members
}) {
  const { t, i18n } = useTranslation()
  const figure = new Intl.NumberFormat(i18n.language, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  return (
    <Column title={title} aside={inDays(days, i18n.language)}>
      <div className="rs-heats" data-matrix="">
        <table>
          <thead>
            <tr>
              <td />
              {rows.map(({ symbol }) => (
                <th key={symbol} scope="col">
                  {symbol}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ name, symbol }, i) => (
              <tr key={symbol}>
                <th scope="row" title={name}>
                  <SymbolMark
                    symbol={symbol}
                    name={name}
                    members={members}
                    size={22}
                  />
                  <span>{symbol}</span>
                </th>
                {values[i].map((value, j) =>
                  i === j || value === null ? (
                    <td key={j} className="rs-heat" data-self="" />
                  ) : (
                    <td
                      key={j}
                      className="rs-heat"
                      style={vars({
                        '--tone': value < 0 ? 'var(--rs-2)' : 'var(--rs-1)',
                        '--strength': Math.abs(value),
                      })}
                    >
                      {figure.format(value)}
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="rs-foot mt-3">{t('researchPage.block.matrixNote')}</p>
    </Column>
  )
}

/** From this much between the smallest and the largest, each step is ten times the last. */
const WIDE = 60

function scaleFor(values: ReadonlyArray<number>) {
  const low = Math.min(...values)
  const high = Math.max(...values)
  const tens = low > 0 && high / low > WIDE
  const by = tens ? Math.log10 : (value: number) => value
  // A little air, so that no dot lies on the edge.
  const air = (by(high) - by(low) || Math.abs(by(high)) || 1) * 0.09
  const from = by(low) - air
  const to = by(high) + air
  const ticks = tens ? decadesBetween(low, high) : ticksBetween(from, to, 4)
  return { ticks, at: (value: number) => (by(value) - from) / (to - from) }
}

export function DotsView({
  block: { title, across, up, points, cited },
  sources,
}: {
  block: DotsBlock
  sources: Sources
}) {
  const { i18n } = useTranslation()
  const plot = useRef<HTMLDivElement>(null)
  const width = useWidth(plot)
  const height = width < 520 ? 300 : 380
  const figure = (value: number) => shortNumber(value, i18n.language)

  const draw = () => {
    if (width === 0) return null
    const LEFT = 46
    const BOTTOM = 26
    const plotWidth = width - LEFT - 8
    const horizontal = scaleFor(points.map((point) => point.x))
    const vertical = scaleFor(points.map((point) => point.y))
    const x = (value: number) => LEFT + horizontal.at(value) * plotWidth
    const y = (value: number) =>
      6 + (1 - vertical.at(value)) * (height - BOTTOM - 6)
    const dots = points.map((point) => ({
      ...point,
      x: x(point.x),
      y: y(point.y),
      width: wordsWidth(point.name, 150),
    }))
    // The one it is about gets its name first, the others where there is room.
    const order = [...dots.keys()].sort(
      (a, b) => Number(dots[b].own ?? 0) - Number(dots[a].own ?? 0),
    )
    const room = { width, height: height - BOTTOM }
    const placed = placeNotes(
      order.map((i) => dots[i]),
      dots,
      room,
    )
    const notes = new Map(order.map((i, n) => [i, placed[n]]))
    return (
      <>
        <svg width={width} height={height} aria-hidden>
          <Rules ticks={vertical.ticks} y={y} left={LEFT} width={plotWidth} />
          {horizontal.ticks.map((value) => (
            <rect
              key={value}
              x={x(value) - 0.5}
              y={6}
              width={1}
              height={height - BOTTOM - 6}
              fill="var(--pane-rule)"
              opacity={0.6}
            />
          ))}
          {dots.map((dot, i) => (
            <circle
              key={i}
              cx={dot.x}
              cy={dot.y}
              r={dot.own ? 9 : 6}
              fill={dot.own ? 'var(--rs-1)' : 'var(--foreground)'}
              stroke="var(--card)"
              strokeWidth={2}
            />
          ))}
        </svg>
        <Ticks ticks={vertical.ticks} y={y} text={figure} />
        {horizontal.ticks.map((value) => (
          <Under key={value} at={x(value)} top={height - 12}>
            {figure(value)}
          </Under>
        ))}
        {dots.map((dot, i) => {
          const at = notes.get(i)
          return at ? (
            <span
              key={i}
              className="rs-note-at"
              data-own={dot.own ? '' : undefined}
              data-one=""
              style={{
                left: at.left,
                top: at.top,
                transform:
                  at.align === 'right' ? 'translateX(-100%)' : undefined,
              }}
            >
              {dot.name}
            </span>
          ) : null
        })}
        <Reading
          title={title}
          width={width}
          places={dots.map((dot) => ({ x: dot.x, y: dot.y }))}
          read={(i) => ({
            title: points[i].name,
            rows: [
              { name: across, value: figure(points[i].x) },
              { name: up, value: figure(points[i].y) },
            ],
          })}
        >
          {(i) => (
            <svg
              className="rs-through"
              width={width}
              height={height}
              aria-hidden
            >
              <circle
                cx={dots[i].x}
                cy={dots[i].y}
                r={dots[i].own ? 14 : 11}
                fill="none"
                stroke="var(--foreground)"
                strokeWidth={2}
              />
            </svg>
          )}
        </Reading>
      </>
    )
  }

  return (
    <Column title={title}>
      <p className="rs-axis">{up}</p>
      <div ref={plot} className="rs-plot" style={{ height }}>
        {draw()}
      </div>
      <p className="rs-axis" data-across="">
        {across}
      </p>
      <Cites cited={cited} sources={sources} />
    </Column>
  )
}

export function TilesView({
  block: { title, unit, parts, cited },
  members,
  sources,
}: {
  block: TilesBlock
  members: Members
  sources: Sources
}) {
  const { t, i18n } = useTranslation()
  const plot = useRef<HTMLDivElement>(null)
  const width = useWidth(plot)
  const height = width < 520 ? 320 : 380
  const sorted = [...parts].sort((a, b) => b.value - a.value)
  const all = sorted.reduce((sum, { value }) => sum + value, 0) || 1
  const most = Math.max(5, ...parts.map(({ percent = 0 }) => Math.abs(percent)))
  const moved = parts.some(({ percent }) => percent !== undefined)
  const share = new Intl.NumberFormat(i18n.language, {
    style: 'percent',
    maximumFractionDigits: 1,
  })
  const figure = (value: number) => {
    const text = shortNumber(value, i18n.language)
    return unit === '%' ? `${text}%` : text
  }

  const draw = () => {
    if (width === 0) return null
    const tiles = tilesIn(
      sorted.map(({ value }) => value),
      width,
      height,
    )
    return (
      <>
        {tiles.map((tile, i) => {
          const { name, symbol, value, percent } = sorted[i]
          // Half a word is worse than none: the box under your finger has it.
          const words = tile.width > 62 && tile.height > 40
          const roomy = tile.width > 118 && tile.height > 92
          return (
            <div
              key={name}
              className="rs-tile"
              data-roomy={roomy ? '' : undefined}
              style={{
                left: tile.left,
                top: tile.top,
                width: tile.width,
                height: tile.height,
                ...(percent === undefined
                  ? {}
                  : vars({
                      '--tone': percent < 0 ? 'var(--down)' : 'var(--up)',
                      '--strength': Math.min(1, Math.abs(percent) / most),
                    })),
              }}
            >
              <div>
                {words ? (
                  <>
                    {roomy ? (
                      <SymbolMark
                        symbol={symbol}
                        name={name}
                        members={members}
                        size={26}
                      />
                    ) : null}
                    <b>{roomy ? name : (symbol ?? name)}</b>
                    <span>{figure(value)}</span>
                    {percent !== undefined && tile.height > 66 ? (
                      <span>{formatMove(percent, 0)}</span>
                    ) : null}
                  </>
                ) : null}
              </div>
            </div>
          )
        })}
        <Reading
          title={title}
          width={width}
          places={tiles.map((tile) => ({
            x: tile.left + tile.width / 2,
            y: tile.top + tile.height / 2,
          }))}
          hit={(x, y) =>
            tiles.findIndex(
              (tile) =>
                x >= tile.left &&
                x <= tile.left + tile.width &&
                y >= tile.top &&
                y <= tile.top + tile.height,
            )
          }
          read={(i) => ({
            title: sorted[i].name,
            rows: [
              ...(unit === '%'
                ? []
                : [{ name: unit, value: figure(sorted[i].value) }]),
              {
                name: t('researchPage.block.share'),
                value: share.format(sorted[i].value / all),
              },
              ...(sorted[i].percent === undefined
                ? []
                : [
                    moveRow(sorted[i].percent, {
                      name: t('researchPage.block.month30'),
                    }),
                  ]),
            ],
          })}
        />
      </>
    )
  }

  return (
    <Column title={title} aside={unit === '%' ? undefined : unit}>
      <div ref={plot} className="rs-plot" style={{ height }}>
        {draw()}
      </div>
      {moved ? (
        <p className="rs-foot mt-3">{t('researchPage.block.tilesNote')}</p>
      ) : null}
      <Cites cited={cited} sources={sources} />
    </Column>
  )
}
