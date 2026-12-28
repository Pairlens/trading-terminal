// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** A group in one picture: what each did, and who came back from the fall. */
import { useTranslation } from 'react-i18next'

import type { AskInstrument } from '@/lib/research/ask'
import type { MovesBlock, RankBlock } from '@/lib/research/report'
import { dateText } from '@/lib/format-time'
import { formatMove, moveClass } from '@/lib/format-move'
import { formatCompactUsd } from '@/lib/format-price'
import { Column, vars } from '@/components/research-page/kit'
import { Notes } from '@/components/research-page/blocks/note'
import { RowName } from '@/components/research-page/names/say'
import { SymbolMark } from '@/components/research-page/thing'

type Members = ReadonlyArray<AskInstrument>

const SIDES = { own: 0, payer: 1, supplier: 2 }

export function MovesView({
  block: { title, since, rows, notes },
  members,
}: {
  block: MovesBlock
  members: Members
}) {
  const { t, i18n } = useTranslation()
  const high = Math.max(0, ...rows.map(({ percent }) => percent))
  const low = Math.min(0, ...rows.map(({ percent }) => percent))
  const span = high - low || 1
  const zero = -low / span
  const sorted = [...rows].sort(
    (a, b) =>
      SIDES[a.side ?? 'own'] - SIDES[b.side ?? 'own'] || b.percent - a.percent,
  )
  return (
    <Column
      title={title}
      aside={t('researchPage.block.since', {
        day: dateText(since, i18n.language),
      })}
    >
      <ul className="rs-moves">
        {sorted.map(({ name, symbol, percent, side }, i) => (
          <li
            key={`${side}${symbol}`}
            data-new={i > 0 && sorted[i - 1].side !== side ? '' : undefined}
          >
            <SymbolMark
              symbol={symbol}
              name={name}
              members={members}
              size={26}
            />
            <b title={name}>
              <RowName symbol={symbol}>{name}</RowName>
            </b>
            <span
              className="rs-bar"
              data-zero=""
              style={vars({ '--zero': zero })}
            >
              <i
                style={vars({
                  '--from': percent < 0 ? zero + percent / span : zero,
                  '--size': Math.abs(percent) / span,
                  '--tone': percent < 0 ? 'var(--down-fill)' : 'var(--up-fill)',
                })}
              />
            </span>
            <span className={`rs-num ${moveClass(percent, 0)}`}>
              {formatMove(percent, 0)}
            </span>
          </li>
        ))}
      </ul>
      <Notes notes={notes} />
    </Column>
  )
}

/** What it is worth now against before the fall, from the two we keep. */
const sinceThen = (fell: number, share: number): number => fell * (1 - share)

export function RankView({
  block: { title, by, rows },
  members,
}: {
  block: RankBlock
  members: Members
}) {
  const { t } = useTranslation()
  // One bar that went past the line needs room past the line.
  const most = Math.max(1, ...rows.map(({ share }) => share))
  const line = 1 / most
  const heads =
    by === 'recovered'
      ? [
          t('researchPage.block.low'),
          t('researchPage.block.fell'),
          t('researchPage.block.then'),
        ]
      : by === 'traded'
        ? [
            '',
            t('researchPage.block.tradedNow'),
            t('researchPage.block.tradedBefore'),
          ]
        : ['', t('researchPage.block.together'), '']
  return (
    <Column title={title}>
      <ul className="rs-rank" data-by={by}>
        <li data-head="">
          <span />
          <span />
          <span className="relative">
            {heads[0]}
            {by === 'recovered' ? (
              <span
                className="absolute top-0 -translate-x-1/2 whitespace-nowrap"
                style={{ left: `${line * 100}%` }}
              >
                {t('researchPage.block.before')}
              </span>
            ) : null}
          </span>
          <span>{heads[1]}</span>
          <span>{heads[2]}</span>
        </li>
        {rows.map(({ name, symbol, share, value, before }, i) => (
          <li key={symbol}>
            <SymbolMark
              symbol={symbol}
              name={name}
              members={members}
              size={30}
            />
            <b title={name}>
              <RowName symbol={symbol}>{symbol}</RowName>
            </b>
            <span
              className="rs-bar"
              data-track=""
              data-zero={by === 'recovered' ? '' : undefined}
              style={vars({ '--zero': line, '--track': line })}
            >
              <i
                style={vars({
                  '--size': share / most,
                  '--tone':
                    i === 0 ? 'var(--section-research)' : 'var(--foreground)',
                })}
              />
            </span>
            {by === 'recovered' ? (
              <>
                <span className="rs-num text-quiet">
                  {formatMove(before ?? 0, 0)}
                </span>
                <span
                  className={`rs-num ${moveClass(sinceThen(before ?? 0, value / 100), 0)}`}
                >
                  {formatMove(sinceThen(before ?? 0, value / 100), 0)}
                </span>
              </>
            ) : by === 'traded' ? (
              <>
                <span className="rs-num">{formatCompactUsd(value)}</span>
                <span className="rs-num text-quiet">
                  {before === undefined ? '' : formatCompactUsd(before)}
                </span>
              </>
            ) : (
              <>
                <span className="rs-num">{Math.round(value * 100)}%</span>
                <span />
              </>
            )}
          </li>
        ))}
      </ul>
    </Column>
  )
}
