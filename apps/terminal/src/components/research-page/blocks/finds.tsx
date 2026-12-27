// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Every coin a search came back with, by how much is in its pool and how many
 * people trade it. The box is where somebody would buy yours from you, and
 * most of what has the word in its name is outside of it.
 */
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { normalizeInstrumentId } from '@pairlens/shared/market-ref'

import type { AskInstrument } from '@/lib/research/ask'
import type { FindsBlock, FoundToken } from '@/lib/research/report'
import { formatCompactUsd } from '@/lib/format-price'
import { VENUE_BY_CHAIN } from '@/lib/memecoins/venue-by-chain'
import { Column, useWidth } from '@/components/research-page/kit'
import { useResearchShell } from '@/components/research-page/shell'
import { InstrumentMark } from '@/components/research-page/thing'
import {
  decadesBetween,
  shortNumber,
} from '@/components/research-page/blocks/plot'

/** Under these a sale of your own moves the price, or nobody is there. */
const SELLABLE = { pool: 20_000, trades: 50 }

const LEFT = 52
const BOTTOM = 44

const idOf = ({ chain, address }: { chain: string; address: string }) =>
  `${chain}:${address}`

/** The coin as something with a chart here. Null on a network we do not route. */
export function tokenInstrument(token: FoundToken): AskInstrument | null {
  const market = VENUE_BY_CHAIN[token.chain]
  return market
    ? {
        ref: {
          cls: 'memecoin',
          market,
          id: normalizeInstrumentId('memecoin', `${token.address}-USDC`),
        },
        name: token.symbol,
        iconUrl: token.iconUrl,
      }
    : null
}

function TokenMark({ token, size }: { token: FoundToken; size: number }) {
  return (
    <InstrumentMark
      of={
        tokenInstrument(token) ?? {
          ref: { cls: 'memecoin', market: token.chain, id: token.address },
          name: token.symbol,
          iconUrl: token.iconUrl,
        }
      }
      size={size}
    />
  )
}

export function FindsView({ block }: { block: FindsBlock }) {
  const { t, i18n } = useTranslation()
  const { language } = i18n
  const { openChart } = useResearchShell()
  const plot = useRef<HTMLDivElement>(null)
  const width = useWidth(plot)
  const { title, found, picks } = block
  const height = width < 520 ? 300 : 390

  const draw = () => {
    if (width === 0) return null
    const right = Math.max(10_000, ...found.map(({ tradesDay }) => tradesDay))
    const top = Math.max(1_000_000, ...found.map(({ poolUsd }) => poolUsd))
    const floor = 300
    const across = (trades: number) =>
      LEFT +
      10 +
      (Math.log10(Math.max(1, trades)) / Math.log10(right)) *
        (width - LEFT - 30)
    const up = (pool: number) =>
      16 +
      (1 -
        Math.log10(Math.max(floor, pool) / floor) / Math.log10(top / floor)) *
        (height - BOTTOM - 26)
    const box = { x: across(SELLABLE.trades), y: 6 }
    const picked = new Set(picks.map(idOf))
    return (
      <>
        <svg width={width} height={height} aria-hidden>
          {decadesBetween(1_000, top).map((value) => (
            <rect
              key={value}
              x={LEFT}
              y={up(value)}
              width={width - LEFT}
              height={1}
              fill="var(--pane-rule)"
              opacity={0.6}
            />
          ))}
          <rect
            x={box.x}
            y={box.y}
            width={width - box.x - 4}
            height={up(SELLABLE.pool) - box.y}
            rx={10}
            fill="color-mix(in srgb, var(--section-research) 18%, transparent)"
            stroke="var(--section-research)"
            strokeWidth={2}
            strokeDasharray="6 5"
          />
        </svg>
        <span
          className="rs-inside"
          style={{ left: box.x + 14, top: box.y + 12 }}
        >
          {t('researchPage.block.sellable')}
        </span>
        {decadesBetween(1_000, top).map((value) => (
          <span
            key={value}
            className="rs-tick"
            style={{ left: 0, top: up(value) }}
          >
            {shortNumber(value, language)}
          </span>
        ))}
        {decadesBetween(1, right).map((value) => (
          <span
            key={value}
            className="rs-tick"
            data-x=""
            style={{ left: across(value), top: height - 30 }}
          >
            {value.toLocaleString(language)}
          </span>
        ))}
        <span
          className="rs-tick"
          data-x=""
          style={{ left: LEFT + (width - LEFT) / 2, top: height - 8 }}
        >
          {t('researchPage.block.tradesDay')}
        </span>
        {found
          .filter((token) => !picked.has(idOf(token)))
          .map((token) => (
            <span
              key={idOf(token)}
              className="rs-dot"
              data-faint=""
              title={token.symbol}
              style={{
                position: 'absolute',
                left: across(token.tradesDay),
                top: up(token.poolUsd),
              }}
            />
          ))}
        {found
          .filter((token) => picked.has(idOf(token)))
          .map((token) => {
            const x = across(token.tradesDay)
            // The word goes to the side that has room for it.
            const before = x > width * 0.6
            return (
              <span
                key={idOf(token)}
                className="flex items-center gap-1.5 text-[13px] font-semibold"
                style={{
                  position: 'absolute',
                  left: x,
                  top: up(token.poolUsd),
                  flexDirection: before ? 'row-reverse' : 'row',
                  transform: before
                    ? 'translate(calc(-100% + 13px), -50%)'
                    : 'translate(-13px, -50%)',
                }}
              >
                <TokenMark token={token} size={26} />
                {token.symbol}
              </span>
            )
          })}
      </>
    )
  }

  const cards = picks.flatMap(({ text, ...id }) => {
    const token = found.find((one) => idOf(one) === idOf(id))
    return token ? [{ token, text }] : []
  })
  const month = new Intl.DateTimeFormat(language, {
    month: 'short',
    year: 'numeric',
  })
  return (
    <>
      <Column title={title} aside={t('researchPage.block.pool')}>
        <div ref={plot} className="rs-plot" style={{ height }}>
          {draw()}
        </div>
      </Column>
      {cards.length > 0 ? (
        <ul className="rs-picks">
          {cards.map(({ token, text }) => {
            const { symbol, worthUsd, poolUsd, tradesDay, since } = token
            const instrument = tokenInstrument(token)
            return (
              <li key={idOf(token)} className="rs-col rs-pick">
                <TokenMark token={token} size={44} />
                <h3>{symbol}</h3>
                <p>{text}</p>
                <dl>
                  {worthUsd === null ? null : (
                    <>
                      <dt>{t('researchPage.block.worth')}</dt>
                      <dd>{formatCompactUsd(worthUsd)}</dd>
                    </>
                  )}
                  <dt>{t('researchPage.block.inPool')}</dt>
                  <dd>{formatCompactUsd(poolUsd)}</dd>
                  <dt>{t('researchPage.block.tradesDay')}</dt>
                  <dd>{tradesDay.toLocaleString(language)}</dd>
                  {since === null ? null : (
                    <>
                      <dt>{t('researchPage.block.sinceMonth')}</dt>
                      <dd>{month.format(since)}</dd>
                    </>
                  )}
                </dl>
                {instrument ? (
                  <button
                    type="button"
                    className="rs-button"
                    onClick={() => openChart(instrument.ref)}
                  >
                    {t('researchPage.block.openChart')}
                  </button>
                ) : null}
              </li>
            )
          })}
        </ul>
      ) : null}
    </>
  )
}
