// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What speaks for and against, each with a drawing and the page it is from. */
import { useTranslation } from 'react-i18next'

import type {
  ClaimsBlock,
  SmallFigure,
  TextBlock,
  TimelineBlock,
} from '@/lib/research/report'
import type { ResearchSource } from '@/lib/research/web'
import { Cites, Column } from '@/components/research-page/kit'
import { Say } from '@/components/research-page/names/say'
import { shortNumber } from '@/components/research-page/blocks/plot'

type Sources = ReadonlyArray<ResearchSource>

const W = 96

function SmallBars({ values }: Extract<SmallFigure, { kind: 'bars' }>) {
  const { i18n } = useTranslation()
  const most = Math.max(...values.map(({ value }) => Math.abs(value))) || 1
  const step = W / values.length
  return (
    <svg viewBox={`0 0 ${W} 66`} aria-hidden>
      {values.map(({ label, value }, i) => {
        const tall = Math.max(2, (Math.abs(value) / most) * 34)
        const middle = i * step + step / 2
        return (
          <g key={`${i}${label}`} textAnchor="middle">
            <text x={middle} y={46 - tall}>
              {shortNumber(value, i18n.language)}
            </text>
            <rect
              x={i * step + 1.5}
              y={51 - tall}
              width={step - 3}
              height={tall}
              rx={3}
              fill={
                i === values.length - 1 ? 'var(--foreground)' : 'var(--lip)'
              }
            />
            <text x={middle} y={64}>
              {label.slice(0, 7)}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

/** Prices in order, and the line that they ran into. */
function SmallPoints({
  values,
  line,
}: Extract<SmallFigure, { kind: 'points' }>) {
  const all = line === undefined ? values : [...values, line]
  const high = Math.max(...all)
  const low = Math.min(...all)
  const y = (value: number) => 12 + ((high - value) / (high - low || 1)) * 34
  const x = (i: number) => 14 + (i * (W - 28)) / Math.max(1, values.length - 1)
  // Figures under each point only while there is room for them.
  const named = values.length <= 3
  return (
    <svg viewBox={`0 0 ${W} 64`} aria-hidden>
      {line === undefined ? (
        <polyline
          points={values.map((value, i) => `${x(i)},${y(value)}`).join(' ')}
          fill="none"
          stroke="var(--lip)"
          strokeWidth={2}
        />
      ) : (
        <line
          x1={0}
          x2={W}
          y1={y(line)}
          y2={y(line)}
          stroke="var(--section-research)"
          strokeWidth={2}
          strokeDasharray="4 4"
        />
      )}
      {values.map((value, i) => (
        <g key={i} textAnchor="middle">
          <circle cx={x(i)} cy={y(value)} r={3.6} fill="var(--foreground)" />
          {named ? (
            <text x={x(i)} y={y(value) + 15}>
              {value}
            </text>
          ) : null}
        </g>
      ))}
    </svg>
  )
}

function Figure({ of }: { of: SmallFigure }) {
  switch (of.kind) {
    case 'bars':
      return <SmallBars {...of} />
    case 'points':
      return <SmallPoints {...of} />
    case 'step':
      return (
        <>
          <del>{of.from}</del>
          <b>{of.to}</b>
        </>
      )
    case 'number':
      return (
        <>
          <b>{of.value}</b>
          {of.label ? <small>{of.label}</small> : null}
        </>
      )
  }
}

export function ClaimsView({
  block: { sides },
  sources,
}: {
  block: ClaimsBlock
  sources: Sources
}) {
  const shown = sides.filter(({ claims }) => claims.length > 0)
  return (
    <div className={shown.length > 1 ? 'rs-two' : undefined}>
      {shown.map(({ title, claims }) => (
        <Column key={title} title={title}>
          <ul className="rs-claims">
            {claims.map(({ title: claim, text, figure, cited }) => (
              <li key={claim} data-plain={figure ? undefined : ''}>
                {figure ? (
                  <div className="rs-small">
                    <Figure of={figure} />
                  </div>
                ) : null}
                <div className="min-w-0">
                  <b>
                    <Say size={null}>{claim}</Say>
                  </b>
                  <p>
                    <Say>{text}</Say>
                  </p>
                  <Cites cited={cited} sources={sources} />
                </div>
              </li>
            ))}
          </ul>
        </Column>
      ))}
    </div>
  )
}

export function TimelineView({
  block: { title, rows },
  sources,
}: {
  block: TimelineBlock
  sources: Sources
}) {
  return (
    <Column title={title}>
      <ol className="rs-chapters">
        {rows.map(({ when, title: chapter, text, value, note, cited }) => (
          <li key={`${when}${chapter}`}>
            <time>{when}</time>
            <div className="min-w-0">
              <b>
                <Say size={null}>{chapter}</Say>
              </b>
              <p>
                <Say>{text}</Say>
              </p>
              <Cites cited={cited} sources={sources} />
            </div>
            <span>
              {value}
              {note ? <small>{note}</small> : null}
            </span>
          </li>
        ))}
      </ol>
    </Column>
  )
}

export function TextView({
  block: { title, text, cited },
  sources,
}: {
  block: TextBlock
  sources: Sources
}) {
  return (
    <Column title={title}>
      <p className="rs-prose">
        <Say>{text}</Say>
      </p>
      <Cites cited={cited} sources={sources} />
    </Column>
  )
}
