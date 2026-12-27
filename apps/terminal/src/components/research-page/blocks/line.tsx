// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Prices over a long time, with what happened written next to them. */
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'

import type { AskAbout } from '@/lib/research/ask'
import type { LineBlock, StoryBlock } from '@/lib/research/report'
import type { ResearchSource } from '@/lib/research/web'
import { dayText } from '@/lib/format-time'
import { formatTokenPrice } from '@/lib/format-price'
import { Cites, Column, useWidth } from '@/components/research-page/kit'
import { dollars, priceText, tickText } from '@/components/research-page/words'
import { NoteAt } from '@/components/research-page/blocks/note'
import {
  decadesBetween,
  pathOf,
  placeNotes,
  ticksBetween,
  wordsWidth,
} from '@/components/research-page/blocks/plot'

const RIGHT = 58
const BOTTOM = 26

/** Where a month or a year begins, as many as there is room for. */
function daysBetween(
  from: number,
  to: number,
  count: number,
  language: string,
): Array<{ at: number; label: string }> {
  const start = new Date(from)
  const months =
    (new Date(to).getFullYear() - start.getFullYear()) * 12 +
    new Date(to).getMonth() -
    start.getMonth()
  const every =
    [1, 2, 3, 6, 12, 24, 60].find((step) => months / step <= count) ?? 120
  const ticks: Array<{ at: number; label: string }> = []
  const first = every >= 12 ? 12 - start.getMonth() : 1
  const format = new Intl.DateTimeFormat(
    language,
    every >= 12 ? { year: 'numeric' } : { month: 'short' },
  )
  for (let month = first; month <= months; month += every) {
    const at = new Date(
      start.getFullYear(),
      start.getMonth() + month,
      1,
    ).getTime()
    ticks.push({ at, label: format.format(at) })
  }
  return ticks
}

export function LineView({
  block: { title, closes, events },
  about,
}: {
  block: LineBlock
  about: AskAbout
}) {
  const { i18n } = useTranslation()
  const { language } = i18n
  const plot = useRef<HTMLDivElement>(null)
  const width = useWidth(plot)
  const small = width < 520
  const height = small ? 240 : 320
  const price = (value: number) =>
    about.kind === 'one' ? priceText(about.ref, value) : dollars(value)

  const draw = () => {
    const first = closes.at(0)
    const last = closes.at(-1)
    if (!first || !last || width === 0) return null
    const plotWidth = width - RIGHT
    const values = closes.map(([, close]) => close)
    const high = Math.max(...values)
    const low = Math.min(...values)
    const x = (at: number) =>
      ((at - first[0]) / (last[0] - first[0] || 1)) * (plotWidth - 6)
    const y = (value: number) =>
      42 + ((high - value) / (high - low || 1)) * (height - BOTTOM - 84)
    const line = closes.map(([at, close]) => ({ x: x(at), y: y(close) }))
    const dots = events.map((event) => {
      const words = `${dayText(event.at, language)}, ${price(event.price)}`
      return {
        ...event,
        words,
        x: Math.max(0, Math.min(plotWidth - 6, x(event.at))),
        y: y(event.price),
        width: Math.max(wordsWidth(event.title), wordsWidth(words, 190, 6.4)),
      }
    })
    const notes = placeNotes(dots, line, {
      width: plotWidth,
      height: height - BOTTOM,
    })
    const before = closes.at(-2)?.[1] ?? last[1]
    return (
      <>
        <svg width={width} height={height} aria-hidden>
          {ticksBetween(low, high, 4).map((value) => (
            <rect
              key={value}
              x={0}
              y={y(value)}
              width={plotWidth}
              height={1}
              fill="var(--pane-rule)"
              opacity={0.6}
            />
          ))}
          <path
            d={pathOf(line)}
            fill="none"
            stroke="var(--foreground)"
            strokeWidth={2}
            strokeLinejoin="round"
          />
          {dots.map((dot) => (
            <circle
              key={dot.at}
              cx={dot.x}
              cy={dot.y}
              r={5}
              fill="var(--section-research)"
              stroke="var(--card)"
              strokeWidth={2}
            />
          ))}
        </svg>
        {ticksBetween(low, high, 4)
          .filter((value) => Math.abs(y(value) - y(last[1])) > 17)
          .map((value) => (
            <span
              key={value}
              className="rs-tick"
              style={{ left: plotWidth + 8, top: y(value) }}
            >
              {tickText(price(value))}
            </span>
          ))}
        <span
          className="rs-tagged"
          style={{
            left: plotWidth + 2,
            top: y(last[1]),
            background:
              last[1] >= before ? 'var(--up-fill)' : 'var(--down-fill)',
            color: 'var(--money-ink)',
          }}
        >
          {price(last[1])}
        </span>
        {daysBetween(first[0], last[0], small ? 4 : 7, language).map(
          ({ at, label }) =>
            x(at) > 14 && x(at) < plotWidth - 14 ? (
              <span
                key={at}
                className="rs-tick"
                data-x=""
                style={{ left: x(at), top: height - 12 }}
              >
                {label}
              </span>
            ) : null,
        )}
        {dots.map((dot, i) => {
          const at = notes[i]
          return at ? (
            <NoteAt key={dot.at} at={at} title={dot.title} text={dot.words} />
          ) : null
        })}
      </>
    )
  }

  const told = events.filter(({ text }) => text)
  return (
    <Column title={title}>
      <div ref={plot} className="rs-plot" style={{ height }}>
        {draw()}
      </div>
      {told.length > 0 ? (
        <ul className="rs-notes">
          {told.map(({ at, title: name, text }) => (
            <li key={at}>
              <b>{name}</b>
              <p>
                <time>{dayText(at, language)}. </time>
                {text}
              </p>
            </li>
          ))}
        </ul>
      ) : null}
    </Column>
  )
}

/** The few prices that were found over the years. Dashes join what is not known. */
export function StoryView({
  block: { title, unit, points, cited },
  sources,
}: {
  block: StoryBlock
  sources: ReadonlyArray<ResearchSource>
}) {
  const { i18n } = useTranslation()
  const plot = useRef<HTMLDivElement>(null)
  const width = useWidth(plot)
  const small = width < 520
  const height = small ? 280 : 340
  const LEFT = 46

  const draw = () => {
    const priced = points.filter(({ price }) => price > 0)
    const first = priced.at(0)
    const last = priced.at(-1)
    if (!first || !last || first === last || width === 0) return null
    const values = priced.map(({ price }) => price)
    const high = Math.max(...values)
    const low = Math.min(...values)
    // Ten times and more between them: each step up is ten times the last.
    const tens = high / low >= 12
    const scale = tens ? Math.log10 : (value: number) => value
    const x = (at: number) =>
      LEFT + 14 + ((at - first.at) / (last.at - first.at)) * (width - LEFT - 34)
    const y = (value: number) =>
      44 +
      ((scale(high) - scale(value)) / (scale(high) - scale(low) || 1)) *
        (height - BOTTOM - 92)
    const ticks = tens ? decadesBetween(low, high) : ticksBetween(low, high, 4)
    const dots = priced.map((point) => ({
      ...point,
      x: x(point.at),
      y: y(point.price),
      top: point.price === high,
      width: Math.max(
        wordsWidth(point.label),
        wordsWidth(point.note, 190, 6.4),
      ),
    }))
    const along = dots.flatMap((dot, i) => {
      const next = dots.at(i + 1)
      return next
        ? Array.from({ length: 24 }, (_, step) => ({
            x: dot.x + ((next.x - dot.x) * step) / 24,
            y: dot.y + ((next.y - dot.y) * step) / 24,
          }))
        : [dot]
    })
    const notes = placeNotes(dots, along, {
      width,
      height: height - BOTTOM,
    })
    return (
      <>
        <svg width={width} height={height} aria-hidden>
          {ticks.map((value) => (
            <rect
              key={value}
              x={LEFT}
              y={y(value)}
              width={width - LEFT}
              height={1}
              fill="var(--pane-rule)"
              opacity={0.6}
            />
          ))}
          <path
            d={pathOf(dots)}
            fill="none"
            stroke="var(--lip)"
            strokeWidth={2.5}
            strokeDasharray="6 6"
          />
        </svg>
        {ticks.map((value) => (
          <span
            key={value}
            className="rs-tick"
            style={{ left: 0, top: y(value) }}
          >
            {tickText(formatTokenPrice(value))}
          </span>
        ))}
        {daysBetween(first.at, last.at, small ? 4 : 7, i18n.language).map(
          ({ at, label }) => (
            <span
              key={at}
              className="rs-tick"
              data-x=""
              style={{ left: x(at), top: height - 12 }}
            >
              {label}
            </span>
          ),
        )}
        {dots.map((dot, i) => {
          const at = notes[i]
          return (
            <span key={dot.at} className="contents">
              <span
                className="rs-dot"
                data-top={dot.top ? '' : undefined}
                style={{ position: 'absolute', left: dot.x, top: dot.y }}
              />
              {at ? <NoteAt at={at} title={dot.label} text={dot.note} /> : null}
            </span>
          )
        })}
      </>
    )
  }

  return (
    <Column title={title} aside={unit}>
      <div ref={plot} className="rs-plot" style={{ height }}>
        {draw()}
      </div>
      <Cites cited={cited} sources={sources} />
    </Column>
  )
}
