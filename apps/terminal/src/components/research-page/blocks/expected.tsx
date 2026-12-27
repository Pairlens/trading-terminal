// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** From one figure to the next, and between which two the next one is expected. */
import { useTranslation } from 'react-i18next'

import type { BridgeBlock, RangesBlock } from '@/lib/research/report'
import type { ResearchSource } from '@/lib/research/web'
import { Cites, Column, vars } from '@/components/research-page/kit'
import { shortNumber } from '@/components/research-page/blocks/plot'

type Sources = ReadonlyArray<ResearchSource>

export function BridgeView({
  block: { title, unit, start, steps, end, cited },
  sources,
}: {
  block: BridgeBlock
  sources: Sources
}) {
  const { t, i18n } = useTranslation()
  const figure = (value: number) => shortNumber(value, i18n.language)
  // Where each step begins: the start, and everything that came or went since.
  let stood = start.value
  const parts = [
    { ...start, is: 'whole' as const, from: 0, to: start.value },
    ...steps.map(({ label, value, rest }) => {
      const from = stood
      stood += value
      return {
        label: rest ? t('researchPage.block.rest') : label,
        value,
        is: rest
          ? ('rest' as const)
          : value < 0
            ? ('less' as const)
            : ('more' as const),
        from,
        to: stood,
      }
    }),
    { ...end, is: 'whole' as const, from: 0, to: end.value },
  ]
  const high = Math.max(0, ...parts.flatMap(({ from, to }) => [from, to]))
  const low = Math.min(0, ...parts.flatMap(({ from, to }) => [from, to]))
  const span = high - low || 1
  return (
    <Column title={title} aside={unit}>
      <ol className="rs-bridge">
        {parts.map(({ label, value, is, from, to }, i) => (
          <li
            key={`${i}${label}`}
            data-is={is}
            style={vars({
              '--from': (Math.min(from, to) - low) / span,
              '--size': Math.abs(to - from) / span,
              '--at': (to - low) / span,
            })}
          >
            <span>
              <i>
                <b>
                  {is !== 'whole' && value > 0 ? '+' : ''}
                  {figure(value)}
                </b>
              </i>
            </span>
            <small>{label}</small>
          </li>
        ))}
      </ol>
      <Cites cited={cited} sources={sources} />
    </Column>
  )
}

export function RangesView({
  block: { title, rows, cited },
  sources,
}: {
  block: RangesBlock
  sources: Sources
}) {
  const { t, i18n } = useTranslation()
  const figure = (value: number) => shortNumber(value, i18n.language)
  const has = (mark: 'middle' | 'own' | 'before') =>
    rows.some((row) => row[mark] !== undefined)
  const marks = (
    [
      ['middle', t('researchPage.block.middle')],
      ['own', t('researchPage.block.ownWord')],
      ['before', t('researchPage.block.lastTime')],
    ] as const
  ).filter(([mark]) => has(mark))
  return (
    <Column title={title}>
      <p className="rs-keys" data-marks="">
        <span>
          <i data-mark="band" />
          {t('researchPage.block.band')}
        </span>
        {marks.map(([mark, word]) => (
          <span key={mark}>
            <i data-mark={mark} />
            {word}
          </span>
        ))}
      </p>
      <ul className="rs-ranges">
        {rows.map((row) => {
          const { name, unit, low, middle, high, before, own } = row
          const all = [low, high, middle, before, own].filter(
            (value) => value !== undefined,
          )
          const from = Math.min(...all)
          const span = Math.max(...all) - from || 1
          const at = (value: number) => (value - from) / span
          return (
            <li key={name}>
              <span>
                <b>{name}</b>
                <small>{unit}</small>
              </span>
              <div className="rs-range">
                <i
                  data-mark="band"
                  style={vars({
                    '--from': at(low),
                    '--size': at(high) - at(low),
                  })}
                />
                {marks.map(([mark]) => {
                  const value = row[mark]
                  return value === undefined ? null : (
                    <i
                      key={mark}
                      data-mark={mark}
                      style={vars({ '--from': at(value) })}
                    />
                  )
                })}
                {/* The two ends say what they are. */}
                <span style={vars({ '--from': at(low) })}>{figure(low)}</span>
                <span data-end="" style={vars({ '--from': at(high) })}>
                  {figure(high)}
                </span>
              </div>
              <dl>
                {marks.map(([mark, word]) => {
                  const value = row[mark]
                  return value === undefined ? null : (
                    <div key={mark}>
                      <dt>{word}</dt>
                      <dd>{figure(value)}</dd>
                    </div>
                  )
                })}
              </dl>
            </li>
          )
        })}
      </ul>
      <Cites cited={cited} sources={sources} />
    </Column>
  )
}
