// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The block it is on. Its title is there first, then its sentences as they are
 * written, or a sketch where a drawing will be. The block takes its place.
 */
import { useTranslation } from 'react-i18next'

import type { Unfinished } from '@/lib/research/draft'
import { vars } from '@/components/research-page/kit'
import { MARK } from '@/components/research-page/names/say'
import { Caret, Typed } from '@/components/research-page/work/typed'
import { ghostName } from '@/components/research-page/work/words'

type Kind = Unfinished['kind']

const IN_ROWS: ReadonlySet<Kind> = new Set<Kind>([
  'table',
  'finds',
  'rank',
  'moves',
  'odds',
  'quotes',
  'falls',
  'ranges',
  'matrix',
  'months',
])
const IN_A_LINE: ReadonlySet<Kind> = new Set<Kind>([
  'chart',
  'line',
  'story',
  'versus',
  'series',
  'after',
])
const IN_BOXES: ReadonlySet<Kind> = new Set<Kind>([
  'facts',
  'tiles',
  'split',
  'dots',
])
const BARS = [0.46, 0.7, 0.38, 0.84, 0.58, 1, 0.66, 0.5, 0.78, 0.9, 0.42, 0.62]

export function Sketch({ kind }: { kind: Kind }) {
  if (IN_ROWS.has(kind))
    return (
      <div className="rs-sketch" data-rows="" aria-hidden>
        {[0.9, 0.72, 0.84, 0.6].map((wide, i) => (
          <i key={wide} style={vars({ '--size': wide, '--i': i })} />
        ))}
      </div>
    )
  if (IN_BOXES.has(kind))
    return (
      <div className="rs-sketch" data-boxes="" aria-hidden>
        {[0, 1, 2, 3].map((i) => (
          <i key={i} style={vars({ '--i': i })} />
        ))}
      </div>
    )
  if (IN_A_LINE.has(kind))
    return (
      <svg
        className="rs-sketch"
        viewBox="0 0 600 120"
        preserveAspectRatio="none"
        aria-hidden
      >
        <path
          d="M4 92 L60 74 L110 86 L170 48 L230 62 L290 30 L350 54 L410 22 L470 44 L530 18 L596 34"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    )
  return (
    <div className="rs-sketch" data-bars="" aria-hidden>
      {BARS.map((size, i) => (
        <i key={i} style={vars({ '--size': size, '--i': i })} />
      ))}
    </div>
  )
}

export function Ghost({ of }: { of: Unfinished }) {
  const { t } = useTranslation()
  const name = ghostName(t, of)
  const { kind, lines } = of
  return (
    <section className="rs-col rs-ghost">
      {name || lines.length === 0 ? (
        <h2>
          <span>
            {name ? <Typed text={name} live /> : null}
            {lines.length > 0 ? null : <Caret />}
          </span>
        </h2>
      ) : null}
      {lines.length > 0 ? (
        lines.map(({ text, title }, i) => (
          <p key={i} data-title={title || undefined}>
            <Typed
              text={text}
              live
              caret={i === lines.length - 1}
              size={title ? null : MARK}
            />
          </p>
        ))
      ) : (
        <Sketch kind={kind} />
      )}
    </section>
  )
}
