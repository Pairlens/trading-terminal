// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Figures out of a page: quarter after quarter, and what a whole is made of. */
import { useTranslation } from 'react-i18next'

import type {
  BarsBlock,
  FactsBlock,
  OddsBlock,
  SplitBlock,
  TableBlock,
} from '@/lib/research/report'
import type { ResearchSource } from '@/lib/research/web'
import { formatPredictionPrice } from '@/lib/format-price'
import { Cites, Column, vars } from '@/components/research-page/kit'
import { besideTitle } from '@/components/research-page/words'
import { Say } from '@/components/research-page/names/say'
import { shortNumber } from '@/components/research-page/blocks/plot'

type Sources = ReadonlyArray<ResearchSource>

export function BarsView({
  block: { title, unit, values, cited },
  sources,
}: {
  block: BarsBlock
  sources: Sources
}) {
  const { t, i18n } = useTranslation()
  const top = Math.max(0, ...values.map(({ value }) => value))
  const bottom = Math.min(0, ...values.map(({ value }) => value))
  const span = top - bottom || 1
  const newest = values.reduce(
    (last, { expected }, i) => (expected ? last : i),
    -1,
  )
  return (
    <Column title={title} aside={unit}>
      <ol className="rs-columns" style={vars({ '--zero': -bottom / span })}>
        {values.map(({ label, value, expected }, i) => (
          <li
            key={`${i}${label}`}
            data-now={i === newest ? '' : undefined}
            data-expected={expected ? '' : undefined}
            title={expected ? t('researchPage.block.expected') : undefined}
          >
            <span>
              <i
                data-under={value < 0 ? '' : undefined}
                style={vars({ '--size': Math.abs(value) / span })}
              >
                <b>{shortNumber(value, i18n.language)}</b>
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

/** The first is the largest and the brightest. */
const SHADES = [100, 46, 28, 18, 13, 10]

export function SplitView({
  block: { title, note, unit, parts, cited },
  sources,
}: {
  block: SplitBlock
  sources: Sources
}) {
  const { i18n } = useTranslation()
  const sorted = [...parts].sort((a, b) => b.value - a.value)
  const shade = (i: number) =>
    `color-mix(in srgb, var(--foreground) ${SHADES[Math.min(i, SHADES.length - 1)]}%, var(--card))`
  const figure = (value: number) => {
    const text = shortNumber(value, i18n.language)
    return unit === '%' ? `${text}%` : text
  }
  return (
    <Column title={title} aside={note}>
      <div className="rs-split" aria-hidden>
        {sorted.map(({ name, value }, i) => (
          <i
            key={name}
            style={vars({ '--share': Math.max(value, 0), '--part': shade(i) })}
          />
        ))}
      </div>
      <ul className="rs-shares">
        {sorted.map(({ name, note: text, value }, i) => (
          <li key={name}>
            <i style={vars({ '--part': shade(i) })} aria-hidden />
            <span>
              {name}
              {text ? <small>{text}</small> : null}
            </span>
            <b>{figure(value)}</b>
          </li>
        ))}
      </ul>
      {unit && unit !== '%' ? <p className="rs-foot mt-2">{unit}</p> : null}
      <Cites cited={cited} sources={sources} />
    </Column>
  )
}

export function FactsView({
  block: { facts },
  sources,
}: {
  block: FactsBlock
  sources: Sources
}) {
  return (
    <ul className="rs-facts">
      {facts.map(({ label, value, text, cited = [] }) => (
        <li key={label} className="rs-col">
          <small>{label}</small>
          <b>
            <Say size={null}>{value}</Say>
          </b>
          {text ? (
            <p>
              <Say>{text}</Say>
            </p>
          ) : null}
          <Cites cited={cited} sources={sources} />
        </li>
      ))}
    </ul>
  )
}

export function TableView({
  block: { title, columns, rows, cited },
  sources,
}: {
  block: TableBlock
  sources: Sources
}) {
  return (
    <Column title={title}>
      <div className="rs-table">
        <table>
          <thead>
            <tr>
              <td />
              {columns.map((name, i) => (
                <th key={`${i}${name}`} scope="col">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ name, cells }) => (
              <tr key={name}>
                <th scope="row">
                  <Say>{name}</Say>
                </th>
                {columns.map((column, i) => (
                  <td key={`${i}${column}`}>{cells[i] ?? ''}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Cites cited={cited} sources={sources} />
    </Column>
  )
}

/** Every outcome with its price, and a mark where the evidence puts it. */
export function OddsView({ block: { of, title, rows } }: { block: OddsBlock }) {
  const { t } = useTranslation()
  return (
    <Column title={title} aside={besideTitle(of)}>
      <ul className="rs-odds">
        <li data-head="" aria-hidden>
          <span>{t('researchPage.block.outcome')}</span>
          <span />
          <span>{t('researchPage.block.price')}</span>
          <span>{t('researchPage.block.says')}</span>
        </li>
        {rows.map(({ name, price, worth }) => (
          <li key={name}>
            <b>{name}</b>
            <span className="rs-bar" data-track="">
              <i
                style={vars({ '--size': price, '--tone': 'var(--foreground)' })}
              />
              {worth === undefined ? null : (
                <i data-mark="" style={vars({ '--from': worth })} />
              )}
            </span>
            <span className="rs-num">{formatPredictionPrice(price)}</span>
            <span className="rs-num">
              {worth === undefined ? '' : formatPredictionPrice(worth)}
            </span>
          </li>
        ))}
      </ul>
    </Column>
  )
}
