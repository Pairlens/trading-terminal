// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a report will look like, before there is one.
 *
 * Only shapes: no figure and no label, because nothing has been found out yet.
 * What is known is real: the logo of what was picked, its members, and the
 * closes of its own chart where a venue has them.
 */
import type { ReactNode } from 'react'

import type { AskAbout, AskInstrument, AskQuestion } from '@/lib/research/ask'
import { AboutMark, InstrumentMark } from '@/components/research-page/thing'

const W = 260
const H = 150

function Drawing({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="h-full max-h-[150px] w-full overflow-visible"
      aria-hidden
    >
      {children}
    </svg>
  )
}

const BOX = {
  fill: 'color-mix(in srgb, var(--section-research) 22%, transparent)',
  stroke: 'var(--section-research)',
  strokeWidth: 2,
  strokeDasharray: '5 5',
}

/** Quarter after quarter, and the next one nobody has seen. */
export function BarsSketch() {
  const heights = [50, 53, 65, 78, 94, 110, 132]
  return (
    <Drawing>
      {heights.map((height, i) => (
        <rect
          key={i}
          x={i * 33}
          y={H - height}
          width={27}
          height={height}
          rx={5}
          fill={
            i === heights.length - 1 ? 'var(--foreground)' : 'var(--raised)'
          }
        />
      ))}
      <rect
        x={heights.length * 33 + 1}
        y={2}
        width={25}
        height={H - 3}
        rx={5}
        fill="none"
        stroke="var(--lip)"
        strokeWidth={2}
        strokeDasharray="5 5"
      />
    </Drawing>
  )
}

/** The money, from who pays to who gets paid. */
export function AroundSketch({
  centre,
  left = [],
  right = [],
}: {
  centre: ReactNode
  left?: ReadonlyArray<ReactNode>
  right?: ReadonlyArray<ReactNode>
}) {
  const rows = [0, 1, 2, 3, 4]
  const side = (marks: ReadonlyArray<ReactNode>) => (
    <span className="grid gap-[9px]">
      {rows.map((i) =>
        marks[i] ? (
          <span key={i}>{marks[i]}</span>
        ) : (
          <span key={i} className="block size-[22px] rounded-[6px] bg-raised" />
        ),
      )}
    </span>
  )
  return (
    <span className="relative flex h-[146px] w-full max-w-[260px] items-center justify-between">
      <svg
        viewBox="0 0 100 146"
        preserveAspectRatio="none"
        className="absolute inset-x-[22px] inset-y-0 h-full! w-[calc(100%-44px)]!"
        aria-hidden
      >
        {rows.map((i) => {
          const y = 11 + i * 31
          return (
            <g key={i} fill="none" vectorEffect="non-scaling-stroke">
              <path
                d={`M0 ${y} C26 ${y} 24 73 50 73`}
                stroke="var(--section-research)"
                strokeWidth={[4, 3, 3, 2, 2][i]}
                vectorEffect="non-scaling-stroke"
              />
              <path
                d={`M50 73 C76 73 74 ${y} 100 ${y}`}
                stroke="var(--lip)"
                strokeWidth={2}
                vectorEffect="non-scaling-stroke"
              />
            </g>
          )
        })}
      </svg>
      <span className="relative">{side(left)}</span>
      <span className="relative">{centre}</span>
      <span className="relative">{side(right)}</span>
    </span>
  )
}

/** HYPE in December, for whoever has not picked anything yet. */
const EXAMPLE = [
  24.1, 23.2, 23.9, 25.4, 24.8, 26.1, 25.2, 24.4, 25.9, 27.3, 26.6, 28.1, 29.4,
  28.7, 27.9, 29.8, 31.2, 30.1, 31.9, 33.4, 32.2, 33.9, 35.1, 34.2,
]

/** Closes in a line, and the box the answer will hold in. */
export function ChartSketch({
  closes = EXAMPLE,
  events = false,
}: {
  closes?: ReadonlyArray<number>
  /** Dots where something happened, in the place of the box. */
  events?: boolean
}) {
  const drawn = closes.slice(-60)
  const high = Math.max(...drawn)
  const low = Math.min(...drawn)
  const span = high - low || 1
  const width = events ? W - 6 : W * 0.7
  const point = (close: number, i: number) =>
    [
      3 + (i / Math.max(1, drawn.length - 1)) * width,
      14 + (1 - (close - low) / span) * (H - 28),
    ] as const
  const points = drawn.map(point)
  const [, last] = points[points.length - 1]
  const top = Math.max(6, last - 26)
  const every = Math.floor(points.length / 4)
  return (
    <Drawing>
      {events ? null : (
        <rect
          x={width + 6}
          y={top}
          width={W - width - 8}
          height={Math.min(56, H - top - 4)}
          rx={5}
          {...BOX}
        />
      )}
      <polyline
        points={points.map((at) => at.join(',')).join(' ')}
        fill="none"
        stroke="var(--foreground)"
        strokeWidth={2.5}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {events
        ? [1, 2, 3].map((i) => {
            const [x, y] = points[i * every]
            return (
              <circle
                key={i}
                cx={x}
                cy={y}
                r={6.5}
                fill="var(--section-research)"
              />
            )
          })
        : null}
    </Drawing>
  )
}

/** A price over the years, with the day everybody remembers. */
export function StorySketch() {
  const points = [
    [8, 138],
    [44, 92],
    [152, 16],
    [214, 50],
    [230, 58],
    [250, 66],
  ]
  return (
    <Drawing>
      <polyline
        points={points.map((at) => at.join(',')).join(' ')}
        fill="none"
        stroke="var(--lip)"
        strokeWidth={2}
        strokeDasharray="4 5"
      />
      {points.map(([x, y], i) => (
        <circle
          key={i}
          cx={x}
          cy={y}
          r={i === 2 ? 11 : 6}
          fill={i === 2 ? 'var(--section-research)' : 'var(--foreground)'}
        />
      ))}
    </Drawing>
  )
}

/** All of them in one picture, the best first. */
export function RankSketch({
  marks = [],
}: {
  marks?: ReadonlyArray<ReactNode>
}) {
  const shares = [1, 0.66, 0.52, 0.4, 0.12]
  return (
    <span className="grid w-full max-w-[260px] gap-[11px]" aria-hidden>
      {shares.map((share, i) => (
        <span
          key={i}
          className="grid grid-cols-[20px_minmax(0,1fr)] items-center gap-3"
        >
          {marks[i] ?? <span className="block size-5 rounded-full bg-raised" />}
          <span className="block h-2.5 rounded-[3px] bg-raised">
            <span
              className="block h-full rounded-[3px]"
              style={{
                width: `${share * 100}%`,
                background:
                  i === 0 ? 'var(--section-research)' : 'var(--foreground)',
              }}
            />
          </span>
        </span>
      ))}
    </span>
  )
}

/** Everything that was found, and the corner where something can be sold. */
export function FindsSketch() {
  const dots = [
    [10, 138],
    [22, 128],
    [30, 142],
    [44, 134],
    [58, 141],
    [70, 120],
    [84, 138],
    [98, 128],
    [112, 142],
    [126, 134],
    [36, 104],
    [62, 96],
    [90, 104],
    [18, 84],
    [48, 66],
    [140, 118],
    [168, 138],
    [206, 142],
    [240, 136],
  ]
  return (
    <Drawing>
      {dots.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={4} fill="var(--lip)" />
      ))}
      <rect x={120} y={8} width={136} height={96} rx={6} {...BOX} />
      {[
        [226, 34, 11],
        [186, 66, 9],
        [142, 82, 8],
      ].map(([cx, cy, r]) => (
        <circle key={cx} cx={cx} cy={cy} r={r} fill="var(--foreground)" />
      ))}
    </Drawing>
  )
}

/** Reasons, each with a figure next to it, the strongest first. */
export function ReasonsSketch() {
  return (
    <Drawing>
      {[0, 1, 2].map((i) => (
        <g key={i} transform={`translate(0 ${i * 54})`}>
          <rect
            width={42}
            height={36}
            rx={8}
            fill={i === 0 ? 'var(--section-research)' : 'var(--raised)'}
          />
          <rect
            x={58}
            y={3}
            width={[170, 138, 152][i]}
            height={10}
            rx={4}
            fill="var(--foreground)"
          />
          <rect
            x={58}
            y={22}
            width={[196, 180, 120][i]}
            height={8}
            rx={4}
            fill="var(--raised)"
          />
        </g>
      ))}
    </Drawing>
  )
}

/** One amount, and whose each part is. */
export function ShareSketch() {
  const parts = [
    [0, 128, 'var(--section-research)'],
    [132, 66, 'var(--foreground)'],
    [202, 34, 'var(--lip)'],
    [240, 20, 'var(--raised)'],
  ] as const
  return (
    <Drawing>
      {parts.map(([x, width, fill]) => (
        <g key={x}>
          <rect x={x} y={26} width={width} height={48} rx={8} fill={fill} />
          <rect
            x={x}
            y={88}
            width={width * 0.6}
            height={9}
            rx={4}
            fill="var(--raised)"
          />
        </g>
      ))}
    </Drawing>
  )
}

/** Side by side, the same lines for each. */
export function SidesSketch({ marks }: { marks: ReadonlyArray<ReactNode> }) {
  const lines = [
    [78, 52, 64],
    [40, 78, 58],
    [66, 34, 80],
    [54, 70, 30],
  ]
  return (
    <span className="grid w-full max-w-[280px] grid-cols-3 gap-4" aria-hidden>
      {[0, 1, 2].map((side) => (
        <span key={side} className="grid gap-[13px]">
          {marks[side] ?? (
            <span className="block size-[26px] rounded-[8px] border-2 border-dashed border-(--lip)" />
          )}
          {lines.map((line, i) => (
            <span
              key={i}
              className="block h-[9px] rounded-[3px]"
              style={{
                width: `${line[side]}%`,
                background:
                  line[side] === Math.max(...line)
                    ? 'var(--foreground)'
                    : 'var(--raised)',
              }}
            />
          ))}
        </span>
      ))}
    </span>
  )
}

/** The dates to come, one after the other. */
export function DatesSketch() {
  return (
    <Drawing>
      <path d="M12 12 V138" stroke="var(--lip)" strokeWidth={2} />
      {[12, 54, 96, 138].map((y, i) => (
        <g key={y}>
          <circle
            cx={12}
            cy={y}
            r={i === 0 ? 10 : 7}
            fill={i === 0 ? 'var(--section-research)' : 'var(--foreground)'}
          />
          <rect
            x={42}
            y={y - 12}
            width={[150, 120, 168, 96][i]}
            height={10}
            rx={4}
            fill="var(--foreground)"
          />
          <rect
            x={42}
            y={y + 5}
            width={[204, 176, 190, 148][i]}
            height={8}
            rx={4}
            fill="var(--raised)"
          />
        </g>
      ))}
    </Drawing>
  )
}

/** The bets on one side and on the other, price by price. */
export function CrowdSketch() {
  const rows = [
    [28, 96],
    [44, 72],
    [62, 40],
    [92, 26],
    [70, 14],
  ]
  return (
    <Drawing>
      {rows.map(([left, right], i) => (
        <g key={i}>
          <rect
            x={W / 2 - 3 - left}
            y={i * 31}
            width={left}
            height={22}
            rx={5}
            fill="var(--foreground)"
          />
          <rect
            x={W / 2 + 3}
            y={i * 31}
            width={right}
            height={22}
            rx={5}
            fill={i === 0 ? 'var(--section-research)' : 'var(--raised)'}
          />
        </g>
      ))}
    </Drawing>
  )
}

/** A dollar that was not one for some days, until its own closes are there. */
const SLIPPED = [
  1, 1, 0.999, 1, 1.001, 1, 1, 0.98, 0.93, 0.96, 0.99, 1, 1, 1, 1.001, 1, 1, 1,
  0.997, 1, 1, 1, 1, 1,
]

const markOf = (one: AskInstrument, size: number) => (
  <InstrumentMark
    key={`${one.ref.market}:${one.ref.id}`}
    of={one}
    size={size}
  />
)

/** The shape of the answer to one question, about this one thing. */
export function AnswerSketch({
  question,
  about,
  others,
  closes,
}: {
  question: AskQuestion
  about: AskAbout
  others: ReadonlyArray<AskInstrument>
  closes?: ReadonlyArray<number>
}) {
  const members = about.kind === 'group' ? about.members : []
  switch (question) {
    case 'understand':
    case 'expect':
    case 'talk':
    case 'flows':
      return <BarsSketch />
    case 'around':
      return <AroundSketch centre={<AboutMark about={about} size={54} />} />
    case 'chart':
      return <ChartSketch closes={closes} />
    case 'why':
    case 'history':
      return <ChartSketch closes={closes} events />
    case 'peg':
      return <ChartSketch closes={closes ?? SLIPPED} events />
    case 'compare':
    case 'worth':
      return (
        <SidesSketch
          marks={[
            <AboutMark key="it" about={about} size={26} />,
            ...others.slice(0, 2).map((one) => markOf(one, 26)),
          ]}
        />
      )
    case 'earns':
    case 'holders':
    case 'owners':
    case 'inside':
    case 'supply':
    case 'backing':
      return <ShareSketch />
    case 'crowd':
      return <CrowdSketch />
    case 'story':
      return <StorySketch />
    case 'settles':
    case 'changes':
    case 'ahead':
    case 'reports':
      return <DatesSketch />
    case 'odds':
    case 'traits':
    case 'recovered':
    case 'traded':
    case 'common':
    case 'nfts':
    case 'companies':
      return (
        <RankSketch marks={members.slice(0, 5).map((one) => markOf(one, 20))} />
      )
    case 'coins':
      return <FindsSketch />
    case 'uses':
    case 'risks':
    case 'explain':
    case 'own':
      return <ReasonsSketch />
  }
}
