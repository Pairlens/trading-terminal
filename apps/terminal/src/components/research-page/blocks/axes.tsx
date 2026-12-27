// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What stands around a drawing: the lines behind it and the figures beside it. */
import type { ReactNode } from 'react'

import { daysBetween } from '@/components/research-page/blocks/plot'

/** Thin lines across, and a stronger one where nothing was won or lost. */
export function Rules({
  ticks,
  y,
  left = 0,
  width,
  zero = false,
}: {
  ticks: ReadonlyArray<number>
  y: (value: number) => number
  left?: number
  width: number
  zero?: boolean
}) {
  return ticks.map((value) => (
    <rect
      key={value}
      x={left}
      y={y(value) - 0.5}
      width={width}
      height={1}
      fill={zero && value === 0 ? 'var(--lip)' : 'var(--pane-rule)'}
      opacity={zero && value === 0 ? 1 : 0.6}
    />
  ))
}

export function Ticks({
  ticks,
  y,
  left = 0,
  text,
}: {
  ticks: ReadonlyArray<number>
  y: (value: number) => number
  left?: number
  text: (value: number) => ReactNode
}) {
  return ticks.map((value) => (
    <span key={value} className="rs-tick" style={{ left, top: y(value) }}>
      {text(value)}
    </span>
  ))
}

/** Words under a drawing, each in the middle of its place. */
export function Under({
  at,
  top,
  children,
}: {
  at: number
  top: number
  children: ReactNode
}) {
  return (
    <span className="rs-tick" data-x="" style={{ left: at, top }}>
      {children}
    </span>
  )
}

/** The months or years under a drawing of prices. */
export function Months({
  from,
  to,
  x,
  low,
  high,
  top,
  language,
}: {
  from: number
  to: number
  x: (at: number) => number
  /** The first and last place where a word still fits. */
  low: number
  high: number
  top: number
  language: string
}) {
  return daysBetween(from, to, high - low < 460 ? 4 : 7, language).map(
    ({ at, label }) =>
      x(at) > low && x(at) < high ? (
        <Under key={at} at={x(at)} top={top}>
          {label}
        </Under>
      ) : null,
  )
}
