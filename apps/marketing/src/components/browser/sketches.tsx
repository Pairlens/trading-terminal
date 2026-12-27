// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The little drawings in the desks of /browser: a few flat shapes that say what
// kind of panel or page it is. No numbers and no words, so nothing in them can
// be read as data.
import type { ReactNode } from 'react'

export type Panel = 'flow' | 'candles' | 'quote' | 'odds' | 'pool' | 'ticket'
export type Page = 'posts' | 'video' | 'table' | 'drawing'

const UP = 'var(--up)'
const DOWN = 'var(--down)'

const FLOW = [
  [70, 24],
  [52, 42],
  [84, 10],
  [38, 56],
] as const
/** Where each candle starts and how far it goes, up when it is above zero. */
const CANDLES = [
  [70, 12],
  [58, -8],
  [66, 16],
  [50, 10],
  [40, -14],
  [54, 20],
  [34, -9],
  [43, 14],
  [29, 13],
  [16, -10],
  [26, 14],
] as const

const PANELS: Record<Panel, ReactNode> = {
  flow: FLOW.map(([bought, sold], at) => (
    <g key={at}>
      <rect x="0" y={at * 24} width={bought * 2} height="16" rx="4" fill={UP} />
      <rect
        x={bought * 2 + 6}
        y={at * 24}
        width={sold * 2}
        height="16"
        rx="4"
        fill={DOWN}
      />
    </g>
  )),
  candles: CANDLES.map(([from, by], at) => (
    <rect
      key={at}
      x={at * 18}
      y={Math.min(from, from - by)}
      width="11"
      height={Math.abs(by)}
      rx="2"
      fill={by > 0 ? UP : DOWN}
    />
  )),
  quote: (
    <>
      <rect x="0" y="8" width="96" height="76" rx="8" fill={UP} />
      <rect x="104" y="28" width="96" height="56" rx="8" fill={DOWN} />
    </>
  ),
  odds: (
    <g fill="none" strokeWidth="5" strokeLinejoin="round">
      <path
        d="M0 62h34l20-10 26 6 24-20 22 4 26-26 48-6"
        stroke="var(--field-cyan)"
      />
      <path
        d="M0 32h34l20 10 26-6 24 20 22-4 26 26 48 6"
        stroke="var(--field-orange)"
      />
    </g>
  ),
  pool: (
    <>
      <circle cx="72" cy="48" r="44" fill="var(--field-iris)" />
      <circle cx="130" cy="48" r="44" fill="var(--cream)" />
    </>
  ),
  ticket: (
    <>
      <rect x="0" y="0" width="97" height="26" rx="6" fill={UP} />
      <rect x="103" y="0" width="97" height="26" rx="6" fill="var(--key)" />
      <rect x="0" y="34" width="200" height="22" rx="6" fill="var(--key)" />
      <rect x="0" y="64" width="200" height="30" rx="6" fill={UP} />
    </>
  ),
}

const lines = (rows: ReadonlyArray<readonly [number, number, number]>) =>
  rows.map(([x, y, width]) => (
    <rect key={y} x={x} y={y} width={width} height="7" rx="3.5" />
  ))

const PAGES: Record<Page, ReactNode> = {
  posts: (
    <g opacity="0.85">
      {[0, 34, 68].map((y) => (
        <circle key={y} cx="11" cy={y + 13} r="11" />
      ))}
      {lines([
        [32, 4, 150],
        [32, 18, 96],
        [32, 38, 124],
        [32, 52, 160],
        [32, 72, 142],
        [32, 86, 70],
      ])}
    </g>
  ),
  video: (
    <>
      <rect x="0" y="0" width="200" height="94" rx="8" />
      <path d="M84 26v42l36-21z" fill="var(--white)" />
    </>
  ),
  table: (
    <g opacity="0.85">
      {[0, 20, 40, 60, 80].map((y) => (
        <g key={y}>
          <rect x="0" y={y} width="62" height="8" rx="4" />
          <rect x="78" y={y} width="40" height="8" rx="4" />
          <rect x="150" y={y} width="50" height="8" rx="4" />
        </g>
      ))}
    </g>
  ),
  drawing: (
    <g fill="none" stroke="currentColor" strokeWidth="5" strokeLinejoin="round">
      <path d="m0 80 30-22 22 14 32-38 24 16 34-30 26 10 32-26" />
      <path d="M0 58 200 -2M0 96 200 40" strokeWidth="2.5" />
    </g>
  ),
}

function Sketch({ children }: { children: ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 200 96"
      preserveAspectRatio="xMinYMax meet"
      fill="currentColor"
    >
      {children}
    </svg>
  )
}

export const PanelSketch = ({ of }: { of: Panel }) => (
  <Sketch>{PANELS[of]}</Sketch>
)

export const PageSketch = ({ of }: { of: Page }) => <Sketch>{PAGES[of]}</Sketch>
