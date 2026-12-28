// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The charts it has read. Its own one draws itself and then points at what
 * stands out in it, one thing after the other. The others are small, and come
 * as they are read.
 */
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { MarketRef } from '@pairlens/shared/market-ref'
import type { LineMark, LiveLine } from '@/lib/research/live-line'
import type { Point } from '@/components/research-page/blocks/plot'
import { dayText } from '@/lib/format-time'
import { formatMove, moveClass } from '@/lib/format-move'
import { useWidth } from '@/components/research-page/kit'
import { pathOf } from '@/components/research-page/blocks/plot'
import { dollars, priceText } from '@/components/research-page/words'

const EACH_MARK_MS = 3_400

function scaled(
  points: LiveLine['points'],
  width: number,
  height: number,
  [top, bottom]: [top: number, bottom: number],
) {
  const closes = points.map(([, close]) => close)
  const high = Math.max(...closes)
  const low = Math.min(...closes)
  const from = points[0]?.[0] ?? 0
  const to = points.at(-1)?.[0] ?? 1
  const x = (at: number) => ((at - from) / (to - from || 1)) * width
  const y = (close: number) =>
    top + ((high - close) / (high - low || 1)) * (height - top - bottom)
  return {
    line: points.map(([at, close]): Point & { at: number } => ({
      at,
      x: x(at),
      y: y(close),
    })),
    x,
    y,
  }
}

/** What stands out, one after the other, once the line is there. */
function useMark(marks: ReadonlyArray<LineMark>): number {
  const [at, setAt] = useState(-1)
  const count = marks.length
  useEffect(() => {
    if (count === 0) return
    const first = setTimeout(() => setAt(0), 1_300)
    const timer = setInterval(
      () => setAt((now) => (now + 1) % count),
      EACH_MARK_MS,
    )
    return () => {
      clearTimeout(first)
      clearInterval(timer)
    }
  }, [count])
  return at
}

export function OwnLine({
  line: { points, marks },
  about,
}: {
  line: LiveLine
  about: MarketRef | null
}) {
  const { t, i18n } = useTranslation()
  const plot = useRef<HTMLDivElement>(null)
  const width = useWidth(plot)
  const height = 168
  const mark = marks.at(useMark(marks))
  const { line, x, y } = scaled(points, width, height, [46, 14])
  const last = line.at(-1)

  const between =
    mark && 'from' in mark
      ? line.filter(({ at }) => at >= mark.from && at <= mark.to)
      : []
  const spot = !mark
    ? null
    : 'at' in mark
      ? { x: x(mark.at), y: y(mark.close) }
      : between.reduce<Point | null>(
          (top, point) => (top && top.y <= point.y ? top : point),
          null,
        )
  // Its words stay inside, whichever end it is at.
  const side = spot && width ? Math.min(1, Math.max(0, spot.x / width)) : 0
  return (
    <div className="rs-own">
      <div ref={plot} className="rs-own-plot" style={{ height }}>
        {width > 0 && last ? (
          <svg width={width} height={height} aria-hidden>
            <path className="rs-own-line" d={pathOf(line)} pathLength={1} />
            {between.length > 1 ? (
              <path
                key={mark?.kind}
                className="rs-own-part"
                d={pathOf(between)}
                pathLength={1}
              />
            ) : null}
            {spot && between.length === 0 ? (
              <circle
                key={mark?.kind}
                className="rs-own-dot"
                cx={spot.x}
                cy={spot.y}
                r={6}
              />
            ) : null}
            <circle className="rs-own-end" cx={last.x} cy={last.y} r={4} />
          </svg>
        ) : null}
        {mark && spot ? (
          <p
            key={mark.kind}
            className="rs-own-mark"
            style={{
              left: spot.x,
              top: Math.max(0, spot.y - 44),
              transform: `translateX(${-side * 100}%)`,
            }}
          >
            <span>{t(`researchPage.work.mark.${mark.kind}`)}</span>
            {'at' in mark ? (
              <b>
                {about ? priceText(about, mark.close) : dollars(mark.close)}
                <small>{dayText(mark.at, i18n.language)}</small>
              </b>
            ) : (
              <b className={moveClass(mark.percent)}>
                {formatMove(mark.percent)}
              </b>
            )}
          </p>
        ) : null}
      </div>
    </div>
  )
}

const SPARK = { width: 96, height: 34 }

export function SmallLines({ lines }: { lines: ReadonlyArray<LiveLine> }) {
  const { t } = useTranslation()
  if (lines.length === 0) return null
  return (
    <ul className="rs-sparks">
      {lines.map(({ name, points, month }) => (
        <li key={name}>
          <span>
            <b>{name}</b>
            {month === null ? null : (
              <small
                className={moveClass(month)}
                title={t('researchPage.work.figure.month', {
                  move: formatMove(month),
                })}
              >
                {formatMove(month)}
              </small>
            )}
          </span>
          <svg {...SPARK} viewBox={`0 0 ${SPARK.width} ${SPARK.height}`}>
            <path
              className="rs-own-line"
              d={pathOf(scaled(points, SPARK.width, SPARK.height, [4, 4]).line)}
              pathLength={1}
            />
          </svg>
        </li>
      ))}
    </ul>
  )
}
