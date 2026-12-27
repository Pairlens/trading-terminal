// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The figures under your finger.
 *
 * It lies over a drawing and finds the nearest thing in it, so nobody has to
 * hit a line that is two pixels thin. The arrow keys walk through the same
 * places, and what is said out loud is what the box says. It keeps where you
 * point to itself: the drawing under it is not drawn again.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { KeyboardEvent, PointerEvent, ReactNode } from 'react'

import { formatMove, moveClass } from '@/lib/format-move'

export type Place = { x: number; y?: number }

export type ReadRow = {
  name?: string
  value: string
  /** The colour it has in the drawing. */
  colour?: string
  /** A move, which is green or red. */
  tone?: number
}

export type Read = { title: string; rows: ReadonlyArray<ReadRow> }

/** A move in a box: its text and its colour. */
export const moveRow = (
  percent: number,
  {
    digits = 1,
    ...row
  }: Omit<ReadRow, 'value' | 'tone'> & { digits?: number } = {},
): ReadRow => ({ ...row, value: formatMove(percent, digits), tone: percent })

const nearest = (
  places: ReadonlyArray<Place>,
  x: number,
  y: number,
  [from, to]: readonly [number, number],
) => {
  let best = from
  let least = Infinity
  for (let i = from; i < to; i++) {
    const place = places[i]
    const away =
      place.y === undefined
        ? Math.abs(place.x - x)
        : Math.hypot(place.x - x, place.y - y)
    if (away < least) {
      least = away
      best = i
    }
  }
  return best
}

export function Reading({
  title,
  places,
  read,
  width,
  within = () => [0, places.length],
  hit,
  children,
}: {
  /** What the drawing is, for whoever only hears it. */
  title: string
  places: ReadonlyArray<Place>
  read: (i: number) => Read
  width: number
  /** Which of the places can be meant, where two drawings share the room. */
  within?: (x: number) => readonly [from: number, to: number]
  /** For places that have a size: the one you are in, or -1. */
  hit?: (x: number, y: number) => number
  /** What lights up there: a line through the day, a ring around a dot. */
  children?: (i: number) => ReactNode
}) {
  const { t } = useTranslation()
  const [at, setAt] = useState<number | null>(null)
  if (places.length === 0) return null
  // The places can change under it, with the width or with a new candle.
  const i = at === null ? null : Math.min(at, places.length - 1)
  const said = (one: Read) =>
    [
      one.title,
      ...one.rows.map(({ name, value }) =>
        [name, value].filter(Boolean).join(' '),
      ),
    ].join(', ')

  const point = ({ currentTarget, clientX, clientY }: PointerEvent) => {
    const { left, top } = currentTarget.getBoundingClientRect()
    const x = clientX - left
    const y = clientY - top
    const inside = hit?.(x, y) ?? -1
    setAt(inside < 0 ? nearest(places, x, y, within(x)) : inside)
  }
  const walk = (event: KeyboardEvent) => {
    const last = places.length - 1
    const from = i ?? (event.key === 'ArrowLeft' ? places.length : -1)
    const to =
      event.key === 'ArrowRight' || event.key === 'ArrowUp'
        ? Math.min(last, from + 1)
        : event.key === 'ArrowLeft' || event.key === 'ArrowDown'
          ? Math.max(0, from - 1)
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : null
    if (to === null) return
    event.preventDefault()
    setAt(to)
  }

  const place = i === null ? null : places[i]
  const box = i === null ? null : read(i)
  // It hangs on the side with more room, and never leaves the drawing.
  const left = place ? place.x > width / 2 : false
  return (
    <div
      className="rs-reading"
      role="slider"
      tabIndex={0}
      aria-label={`${title}. ${t('researchPage.block.walk')}`}
      aria-valuemin={1}
      aria-valuemax={places.length}
      aria-valuenow={(i ?? 0) + 1}
      aria-valuetext={box ? said(box) : ''}
      onPointerMove={point}
      onPointerDown={point}
      onPointerLeave={(event) => {
        // A finger leaves when it lifts, and then it is time to read.
        if (event.pointerType === 'mouse') setAt(null)
      }}
      onBlur={() => setAt(null)}
      onKeyDown={walk}
    >
      {i !== null && place && box ? (
        <>
          {children?.(i)}
          <div
            className="rs-read"
            data-left={left ? '' : undefined}
            style={{
              left: left ? undefined : place.x + 14,
              right: left ? width - place.x + 14 : undefined,
              top: place.y === undefined ? 4 : Math.max(0, place.y - 26),
            }}
          >
            <small>{box.title}</small>
            <dl>
              {box.rows.map(({ name, value, colour, tone }, row) => (
                <div key={`${row}${name}`}>
                  {name ? (
                    <dt>
                      {colour ? (
                        <i style={{ background: colour }} aria-hidden />
                      ) : null}
                      {name}
                    </dt>
                  ) : null}
                  <dd
                    className={tone === undefined ? undefined : moveClass(tone)}
                  >
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </>
      ) : null}
    </div>
  )
}

/** The line through the day somebody points at, and a dot on each line. */
export function Through({
  x,
  height,
  width,
  dots = [],
}: {
  x: number
  height: number
  width: number
  dots?: ReadonlyArray<{ y: number; colour: string }>
}) {
  return (
    <svg className="rs-through" width={width} height={height} aria-hidden>
      <rect x={x - 0.5} y={0} width={1} height={height} fill="var(--quiet)" />
      {dots.map(({ y, colour }, i) => (
        <circle
          key={i}
          cx={x}
          cy={y}
          r={5}
          fill={colour}
          stroke="var(--card)"
          strokeWidth={2}
        />
      ))}
    </svg>
  )
}

/** The column somebody points at, for drawings that are made of columns. */
export function Lit({
  x,
  wide,
  width,
  height,
}: {
  x: number
  wide: number
  width: number
  height: number
}) {
  return (
    <svg className="rs-through" width={width} height={height} aria-hidden>
      <rect
        x={x}
        y={0}
        width={wide}
        height={height}
        rx={6}
        fill="var(--foreground)"
        opacity={0.12}
      />
    </svg>
  )
}
