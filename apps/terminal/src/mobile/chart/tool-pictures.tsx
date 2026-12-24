// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What each drawing tool leaves on a chart, 60 by 40. */
import type { DrawingToolOption } from '@/components/terminal/drawing-tool-catalog'

type Picture = {
  lines?: string
  /** Drawn under the lines, at a third of their strength. */
  area?: string
  dots?: Array<[number, number]>
  ellipse?: [number, number, number, number]
  /** One thick translucent stroke. */
  marker?: string
  /** What is won and what is lost: [y, height] of each. */
  money?: { up: [number, number]; down: [number, number] }
}

const PICTURES: Record<string, Picture> = {
  line: {
    lines: 'M8 31L52 9',
    dots: [
      [8, 31],
      [52, 9],
    ],
  },
  ray: {
    lines: 'M10 30L58 7',
    dots: [
      [10, 30],
      [30, 20.5],
    ],
  },
  hline: { lines: 'M2 20H58', dots: [[30, 20]] },
  vline: { lines: 'M30 2V38', dots: [[30, 20]] },
  channel: { area: 'M4 26L46 8L56 16L14 34z', lines: 'M4 26L46 8M14 34L56 16' },
  fibonacci: { lines: 'M6 5H54M6 14H54M6 20H54M6 26H54M6 35H54' },
  'fib-extension': { lines: 'M6 34L22 14L30 24M36 5H56M36 14H56M36 24H56' },
  'gann-fan': { lines: 'M6 35L56 28M6 35L54 16M6 35L42 6M6 35L22 4' },
  rectangle: { area: 'M9 8H51V32H9z', lines: 'M9 8H51V32H9z' },
  ellipse: { ellipse: [30, 20, 22, 13] },
  'path:triangle': { area: 'M30 5L52 34H8z', lines: 'M30 5L52 34H8z' },
  brush: { lines: 'M6 26C14 6 20 6 24 20S34 38 40 22S50 8 55 14' },
  text: { lines: 'M18 8H42M30 8V33' },
  arrow: { lines: 'M8 32L48 10M35 9L49 9.5L43 21' },
  callout: {
    area: 'M8 6H52V25H26L17 34V25H8z',
    lines: 'M8 6H52V25H26L17 34V25H8z',
  },
  highlighter: { marker: 'M8 24C20 14 40 28 52 16' },
  measure: { lines: 'M14 6V34M8 6H20M8 34H20', area: 'M26 6H54V34H26z' },
  'long-position': { money: { up: [5, 19], down: [26, 9] } },
  'short-position': { money: { up: [16, 19], down: [5, 9] } },
}

export function ToolPicture({
  name,
  icon: Icon,
}: {
  name: string
  /** For a tool nobody has drawn yet. */
  icon: DrawingToolOption['icon']
}) {
  const picture = PICTURES[name] as Picture | undefined
  if (!picture) return <Icon className="my-1.5 size-6" />
  const { lines, area, dots, ellipse, marker, money } = picture
  return (
    <svg
      aria-hidden
      fill="none"
      height={36}
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={2.5}
      viewBox="0 0 60 40"
      width={54}
    >
      {area ? (
        <path d={area} fill="currentColor" fillOpacity={0.3} stroke="none" />
      ) : null}
      {marker ? <path d={marker} strokeOpacity={0.4} strokeWidth={11} /> : null}
      {ellipse ? (
        <ellipse
          cx={ellipse[0]}
          cy={ellipse[1]}
          fill="currentColor"
          fillOpacity={0.3}
          rx={ellipse[2]}
          ry={ellipse[3]}
        />
      ) : null}
      {money ? (
        <g stroke="none">
          <rect
            className="fill-up-fill"
            height={money.up[1]}
            rx={2}
            width={44}
            x={8}
            y={money.up[0]}
          />
          <rect
            className="fill-down-fill"
            height={money.down[1]}
            rx={2}
            width={44}
            x={8}
            y={money.down[0]}
          />
        </g>
      ) : null}
      {lines ? <path d={lines} /> : null}
      {dots?.map(([x, y]) => (
        <circle
          cx={x}
          cy={y}
          fill="currentColor"
          key={`${x}:${y}`}
          r={2.6}
          stroke="none"
        />
      ))}
    </svg>
  )
}
