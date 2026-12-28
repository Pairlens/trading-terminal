// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What a price tends to do: its months, its falls, its days, and what comes after. */
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'

import type { AskAbout } from '@/lib/research/ask'
import type {
  AfterBlock,
  FallsBlock,
  MonthsBlock,
  ProfileBlock,
  SwingsBlock,
} from '@/lib/research/report'
import { dateText } from '@/lib/format-time'
import { formatMove, moveClass } from '@/lib/format-move'
import { Column, useWidth, vars } from '@/components/research-page/kit'
import {
  besideTitle,
  dollars,
  priceText,
  tickText,
} from '@/components/research-page/words'
import {
  Months,
  Rules,
  Ticks,
  Under,
} from '@/components/research-page/blocks/axes'
import {
  Lit,
  Reading,
  Through,
  moveRow,
} from '@/components/research-page/blocks/reading'
import {
  inDays,
  pathOf,
  ticksBetween,
} from '@/components/research-page/blocks/plot'

const DAY = 86_400_000
const BOTTOM = 26

// ── Year under year ──────────────────────────────────────────────────

/** What the strongest colour stands for. One wild month must not pale the rest. */
const strongest = (moves: ReadonlyArray<number>) => {
  const sizes = moves.map(Math.abs).sort((a, b) => a - b)
  return Math.max(1, sizes[Math.floor((sizes.length - 1) * 0.9)] ?? 1)
}

function Cell({ percent, most }: { percent: number | null; most: number }) {
  if (percent === null) return <td className="rs-heat" />
  return (
    <td
      className="rs-heat"
      style={vars({
        '--tone': percent < 0 ? 'var(--down)' : 'var(--up)',
        '--strength': Math.min(1, Math.abs(percent) / most),
      })}
    >
      {/* A phone has room for whole ones only. */}
      <span className="rs-roomy">{formatMove(percent, 1)}</span>
      <span className="rs-tight">
        {formatMove(percent, 0).replace('%', '')}
      </span>
    </td>
  )
}

export function MonthsView({
  block: { of, title, years },
}: {
  block: MonthsBlock
}) {
  const { t, i18n } = useTranslation()
  const most = strongest(
    years.flatMap(({ months }) => months.filter((move) => move !== null)),
  )
  const name = (month: number, style: 'short' | 'narrow') =>
    new Intl.DateTimeFormat(i18n.language, {
      month: style,
      timeZone: 'UTC',
    }).format(Date.UTC(2024, month, 15))
  const rose = Array.from({ length: 12 }, (_, month) => {
    const moves = years
      .map(({ months }) => months[month])
      .filter((move) => move !== null)
    return {
      up: moves.filter((move) => move > 0).length,
      all: moves.length,
    }
  })
  return (
    <Column title={title} aside={besideTitle(of)}>
      <div className="rs-heats">
        <table>
          <thead>
            <tr>
              <td />
              {rose.map((_, month) => (
                <th key={month} scope="col">
                  <span className="rs-roomy">{name(month, 'short')}</span>
                  <span className="rs-tight">
                    {name(month, 'narrow').replace(/[月월]$/, '')}
                  </span>
                </th>
              ))}
              <th scope="col">{t('researchPage.block.year')}</th>
            </tr>
          </thead>
          <tbody>
            {[...years].reverse().map(({ year, months, all }) => (
              <tr key={year}>
                <th scope="row">{year}</th>
                {months.map((percent, month) => (
                  <Cell key={month} percent={percent} most={most} />
                ))}
                <td className={`rs-num ${moveClass(all, 0)}`}>
                  {formatMove(all, 0)}
                </td>
              </tr>
            ))}
          </tbody>
          {years.length > 2 ? (
            <tfoot>
              <tr>
                <th scope="row">{t('researchPage.block.rose')}</th>
                {rose.map(({ up, all }, month) => (
                  <td key={month}>{all > 0 ? `${up}/${all}` : ''}</td>
                ))}
                <td />
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
    </Column>
  )
}

// ── Under the last high ──────────────────────────────────────────────

/** `12 days`, `7 months`: how long something took, the way it is said. */
export function spanText(ms: number, language: string): string {
  const days = Math.max(1, Math.round(ms / DAY))
  const [value, unit] =
    days < 60
      ? [days, 'day']
      : days < 730
        ? [Math.round(days / 30.4), 'month']
        : [Math.round(days / 36.5) / 10, 'year']
  return new Intl.NumberFormat(language, {
    style: 'unit',
    unit,
    unitDisplay: 'long',
  }).format(value)
}

export function FallsView({
  block: { of, title, under, falls },
}: {
  block: FallsBlock
}) {
  const { t, i18n } = useTranslation()
  const { language } = i18n
  const plot = useRef<HTMLDivElement>(null)
  const width = useWidth(plot)
  const small = width < 520
  const height = small ? 200 : 240
  const LEFT = 46
  // Falls of several years in one list: each says which year it was.
  const dated = (at: number) =>
    new Intl.DateTimeFormat(language, { dateStyle: 'medium' }).format(at)

  const draw = () => {
    const first = under.at(0)
    const last = under.at(-1)
    if (!first || !last || width === 0) return null
    const low = Math.min(...under.map(([, value]) => value))
    const x = (at: number) =>
      LEFT + ((at - first[0]) / (last[0] - first[0] || 1)) * (width - LEFT - 10)
    const y = (value: number) =>
      8 + (value / (low || -1)) * (height - BOTTOM - 28)
    const line = under.map(([at, value]) => ({ x: x(at), y: y(value) }))
    const ticks = ticksBetween(low, 0, small ? 3 : 4)
    return (
      <>
        <svg width={width} height={height} aria-hidden>
          <Rules
            ticks={ticks}
            y={y}
            left={LEFT}
            width={width - LEFT - 10}
            zero
          />
          <path
            d={`${pathOf(line)}L${line.at(-1)!.x} ${y(0)}L${line[0].x} ${y(0)}Z`}
            fill="color-mix(in srgb, var(--down) 20%, transparent)"
          />
          <path
            d={pathOf(line)}
            fill="none"
            stroke="var(--down)"
            strokeWidth={2}
            strokeLinejoin="round"
          />
        </svg>
        <Ticks ticks={ticks} y={y} text={(value) => formatMove(value, 0)} />
        <Months
          from={first[0]}
          to={last[0]}
          x={x}
          low={LEFT + 10}
          high={width - 20}
          top={height - 12}
          language={language}
        />
        {falls.map((fall, i) => (
          <span
            key={fall.from}
            className="rs-nth"
            style={{
              left: Math.min(width - 14, x(fall.low)),
              top: Math.min(height - BOTTOM, y(fall.percent) + 13),
            }}
          >
            {i + 1}
          </span>
        ))}
        <Reading
          title={title}
          width={width}
          places={line.map((point) => ({ x: point.x }))}
          read={(i) => ({
            title: dateText(under[i][0], language),
            rows: [
              moveRow(under[i][1], { name: t('researchPage.block.under') }),
            ],
          })}
        >
          {(i) => (
            <Through
              x={line[i].x}
              width={width}
              height={height - BOTTOM}
              dots={[{ y: line[i].y, colour: 'var(--down)' }]}
            />
          )}
        </Reading>
      </>
    )
  }

  return (
    <Column
      title={title}
      aside={besideTitle(of, t('researchPage.block.under'))}
    >
      <div ref={plot} className="rs-plot" style={{ height }}>
        {draw()}
      </div>
      <div className="rs-table" data-figures="">
        <table>
          <thead>
            <tr>
              <th />
              <th>{t('researchPage.block.fell')}</th>
              <th>{t('researchPage.block.from')}</th>
              <th>{t('researchPage.block.lowest')}</th>
              <th>{t('researchPage.block.again')}</th>
            </tr>
          </thead>
          <tbody>
            {falls.map(({ from, low, percent, back }, i) => (
              <tr key={from}>
                <td>
                  <span className="rs-nth">{i + 1}</span>
                </td>
                <th scope="row" className={moveClass(percent, 0)}>
                  {formatMove(percent, 0)}
                </th>
                <td>{dated(from)}</td>
                <td>
                  {dated(low)}
                  <small>{spanText(low - from, language)}</small>
                </td>
                <td>
                  {back === null ? (
                    t('researchPage.block.notYet')
                  ) : (
                    <>
                      {dated(back)}
                      <small>{spanText(back - low, language)}</small>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Column>
  )
}

// ── What came after ──────────────────────────────────────────────────

const STEP = {
  days: 'researchPage.block.twoDays',
  week: 'researchPage.block.week',
  month: 'researchPage.block.month',
} as const

export function AfterView({
  block: { of, title, rows, start, steps },
}: {
  block: AfterBlock
}) {
  const { t, i18n } = useTranslation()
  const { language } = i18n
  const plot = useRef<HTMLDivElement>(null)
  const width = useWidth(plot)
  const small = width < 520
  const height = small ? 230 : 290
  const LEFT = 46
  const count = start + steps.at(-1)!.bars + 1
  // A path that ends would bend the average, so the ones that are not over yet
  // stay out of it as long as two others are.
  const over = rows.filter(({ path }) => path.length === count)
  const averaged = (over.length > 1 ? over : rows).map(({ path }) => path)
  const mean = Array.from(
    { length: Math.min(...averaged.map((path) => path.length)) },
    (_, i) =>
      averaged.reduce((sum, path) => sum + path[i], 0) / averaged.length,
  )

  const draw = () => {
    if (width === 0) return null
    const plotWidth = width - LEFT - 14
    const all = rows.flatMap(({ path }) => path)
    const high = Math.max(0, ...all)
    const low = Math.min(0, ...all)
    const x = (i: number) => LEFT + (i / (count - 1)) * plotWidth
    const y = (value: number) =>
      30 + ((high - value) / (high - low || 1)) * (height - BOTTOM - 40)
    const line = (path: ReadonlyArray<number>) =>
      pathOf(path.map((value, i) => ({ x: x(i), y: y(value) })))
    const ticks = ticksBetween(low, high, small ? 4 : 5)
    return (
      <>
        <svg width={width} height={height} aria-hidden>
          <Rules ticks={ticks} y={y} left={LEFT} width={plotWidth} zero />
          <rect
            x={x(start) - 1}
            y={20}
            width={2}
            height={height - BOTTOM - 20}
            fill="var(--lip)"
          />
          {rows.map(({ at, path }) => (
            <path
              key={at}
              d={line(path)}
              fill="none"
              stroke="var(--foreground)"
              strokeOpacity={0.34}
              strokeWidth={1.5}
              strokeLinejoin="round"
            />
          ))}
          <path
            d={line(mean)}
            fill="none"
            stroke="var(--rs-1)"
            strokeWidth={3}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </svg>
        <Ticks ticks={ticks} y={y} text={(value) => formatMove(value, 0)} />
        <Under at={x(start)} top={7}>
          {t('researchPage.block.theDay')}
        </Under>
        {steps
          .filter(({ is }) => is !== 'days')
          .map(({ bars, is }) => (
            <span
              key={is}
              className="rs-tick"
              data-x=""
              data-last={is === 'month' ? '' : undefined}
              style={{ left: x(start + bars), top: height - 12 }}
            >
              {t(STEP[is])}
            </span>
          ))}
        <Reading
          title={title}
          width={width}
          places={Array.from({ length: count }, (_, i) => ({ x: x(i) }))}
          read={(i) => ({
            title:
              i === start
                ? t('researchPage.block.theDay')
                : inDays(i - start, language, 'exceptZero'),
            rows: [
              ...(i < mean.length
                ? [
                    moveRow(mean[i], {
                      name: t('researchPage.block.mean'),
                      colour: 'var(--rs-1)',
                    }),
                  ]
                : []),
              ...rows.flatMap(({ at, path }) =>
                i < path.length
                  ? [moveRow(path[i], { name: dateText(at, language) })]
                  : [],
              ),
            ],
          })}
        >
          {(i) => (
            <Through
              x={x(i)}
              width={width}
              height={height - BOTTOM}
              dots={
                i < mean.length
                  ? [{ y: y(mean[i]), colour: 'var(--rs-1)' }]
                  : []
              }
            />
          )}
        </Reading>
      </>
    )
  }

  const thenOf = (path: ReadonlyArray<number>, bars: number) =>
    path.at(start + bars)
  return (
    <Column title={title} aside={besideTitle(of)}>
      <div ref={plot} className="rs-plot" style={{ height }}>
        {draw()}
      </div>
      <p className="rs-keys">
        <span>
          <i style={vars({ '--key-colour': 'var(--rs-1)' })} />
          {t('researchPage.block.mean')}
        </span>
      </p>
      <div className="rs-table" data-figures="">
        <table>
          <thead>
            <tr>
              <th>{t('researchPage.block.theDay')}</th>
              {steps.map(({ is }) => (
                <th key={is}>{t(STEP[is])}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ at, text, path }) => (
              <tr key={at}>
                <th scope="row">
                  {dateText(at, language)}
                  <small>{text}</small>
                </th>
                {steps.map(({ bars, is }) => {
                  const then = thenOf(path, bars)
                  return (
                    <td
                      key={is}
                      className={
                        then === undefined ? undefined : moveClass(then, 1)
                      }
                    >
                      {then === undefined ? '' : formatMove(then, 1)}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">{t('researchPage.block.rose')}</th>
              {steps.map(({ bars, is }) => {
                const known = rows.flatMap(
                  ({ path }) => thenOf(path, bars) ?? [],
                )
                return (
                  <td key={is}>
                    {known.filter((move) => move > 0).length}/{known.length}
                  </td>
                )
              })}
            </tr>
          </tfoot>
        </table>
      </div>
    </Column>
  )
}

// ── How far in a day ─────────────────────────────────────────────────

export function SwingsView({
  block: { of, title, width: step, bars, days, usual, last },
}: {
  block: SwingsBlock
}) {
  const { t, i18n } = useTranslation()
  const { language } = i18n
  const plot = useRef<HTMLDivElement>(null)
  const width = useWidth(plot)
  const height = width < 520 ? 190 : 230
  const digits = step < 0.1 ? 2 : step < 1 ? 1 : 0

  const draw = () => {
    if (width === 0) return null
    const low = bars[0].from
    const high = bars.at(-1)!.from + step
    const most = Math.max(...bars.map((bar) => bar.days), 1)
    const x = (move: number) =>
      6 +
      ((Math.max(low, Math.min(high, move)) - low) / (high - low)) *
        (width - 12)
    const y = (count: number) =>
      26 + (1 - count / most) * (height - BOTTOM - 26)
    const wide = x(low + step) - x(low)
    const isLast = (from: number, i: number) =>
      (last >= from || i === 0) && (last < from + step || i === bars.length - 1)
    const at = bars.findIndex(({ from }, i) => isLast(from, i))
    return (
      <>
        <svg width={width} height={height} aria-hidden>
          <rect
            x={x(usual[0])}
            y={0}
            width={x(usual[1]) - x(usual[0])}
            height={height - BOTTOM}
            rx={8}
            fill="var(--raised)"
          />
          {bars.map(({ from, days: count }, i) => (
            <rect
              key={from}
              x={x(from) + 1}
              y={y(count)}
              width={Math.max(1, wide - 2)}
              height={height - BOTTOM - y(count)}
              rx={Math.min(3, wide / 4)}
              fill={i === at ? 'var(--rs-1)' : 'var(--quiet)'}
            />
          ))}
          <rect
            x={0}
            y={height - BOTTOM}
            width={width}
            height={1}
            fill="var(--lip)"
          />
        </svg>
        {ticksBetween(low, high, width < 520 ? 4 : 8).map((move) =>
          x(move) > 18 && x(move) < width - 18 ? (
            <Under key={move} at={x(move)} top={height - 12}>
              {formatMove(move, digits)}
            </Under>
          ) : null,
        )}
        <Reading
          title={title}
          width={width}
          places={bars.map(({ from }) => ({ x: x(from + step / 2) }))}
          read={(i) => ({
            title: t('researchPage.block.span', {
              low: formatMove(bars[i].from, digits),
              high: formatMove(bars[i].from + step, digits),
            }),
            rows: [
              { value: inDays(bars[i].days, language) },
              ...(i === at
                ? [
                    {
                      name: t('researchPage.block.lastDay'),
                      ...moveRow(last),
                      colour: 'var(--rs-1)',
                    },
                  ]
                : []),
            ],
          })}
        >
          {(i) => (
            <Lit
              x={x(bars[i].from)}
              wide={wide}
              width={width}
              height={height - BOTTOM}
            />
          )}
        </Reading>
      </>
    )
  }

  return (
    <Column title={title} aside={besideTitle(of, inDays(days, language))}>
      <div ref={plot} className="rs-plot" style={{ height }}>
        {draw()}
      </div>
      <ul className="rs-ways" data-two="">
        <li>
          <b>
            <i className="rs-swatch" aria-hidden />
            {t('researchPage.block.span', {
              low: formatMove(usual[0], 1),
              high: formatMove(usual[1], 1),
            })}
          </b>
          <p>{t('researchPage.block.usual')}</p>
        </li>
        <li>
          <b>
            <i
              className="rs-swatch"
              style={vars({ '--key-colour': 'var(--rs-1)' })}
              aria-hidden
            />
            {formatMove(last, 1)}
          </b>
          <p>{t('researchPage.block.lastDay')}</p>
        </li>
      </ul>
    </Column>
  )
}

// ── At which prices ──────────────────────────────────────────────────

export function ProfileView({
  block: { of, title, closes, shelves, most },
  about,
}: {
  block: ProfileBlock
  about: AskAbout
}) {
  const { t, i18n } = useTranslation()
  const { language } = i18n
  const plot = useRef<HTMLDivElement>(null)
  const width = useWidth(plot)
  const small = width < 520
  const height = small ? 270 : 340
  const price = (value: number) =>
    about.kind === 'one' ? priceText(about.ref, value) : dollars(value)
  const span = (low: number, high: number) =>
    t('researchPage.block.span', { low: price(low), high: price(high) })
  const busiest = shelves.reduce((a, b) => (b.share > a.share ? b : a))

  const draw = () => {
    const first = closes.at(0)
    const last = closes.at(-1)
    if (!first || !last || width === 0) return null
    const RIGHT = 60
    const plotWidth = width - RIGHT
    // The prices on the left, and next to them how much was traded at each.
    const lineWidth = plotWidth * (small ? 0.6 : 0.68)
    const low = shelves[0].low
    const high = shelves.at(-1)!.high
    const x = (at: number) =>
      ((at - first[0]) / (last[0] - first[0] || 1)) * (lineWidth - 14)
    const y = (value: number) =>
      6 + ((high - value) / (high - low || 1)) * (height - BOTTOM - 12)
    const line = closes.map(([at, close]) => ({ x: x(at), y: y(close) }))
    const ticks = ticksBetween(low, high, small ? 4 : 6)
    const now = y(last[1])
    const share = (value: number) =>
      new Intl.NumberFormat(language, {
        style: 'percent',
        maximumFractionDigits: 1,
      }).format(value)
    const days = closes.length
    return (
      <>
        <svg width={width} height={height} aria-hidden>
          <rect
            x={0}
            y={y(most[1])}
            width={plotWidth}
            height={y(most[0]) - y(most[1])}
            rx={8}
            fill="color-mix(in srgb, var(--rs-1) 13%, transparent)"
          />
          <Rules ticks={ticks} y={y} width={plotWidth} />
          {shelves.map(({ low: from, high: to, share: part }) => (
            <rect
              key={from}
              x={lineWidth}
              y={y(to) + 1}
              width={Math.max(
                1,
                (part / busiest.share) * (plotWidth - lineWidth),
              )}
              height={Math.max(1, y(from) - y(to) - 2)}
              rx={2}
              fill={
                from >= most[0] && to <= most[1] ? 'var(--rs-1)' : 'var(--key)'
              }
            />
          ))}
          <path
            d={pathOf(line)}
            fill="none"
            stroke="var(--foreground)"
            strokeWidth={2}
            strokeLinejoin="round"
          />
        </svg>
        <Ticks
          ticks={ticks.filter((value) => Math.abs(y(value) - now) > 17)}
          y={y}
          left={plotWidth + 8}
          text={(value) => tickText(price(value))}
        />
        <span className="rs-tagged" style={{ left: plotWidth + 2, top: now }}>
          {price(last[1])}
        </span>
        <Months
          from={first[0]}
          to={last[0]}
          x={x}
          low={12}
          high={lineWidth - 24}
          top={height - 12}
          language={language}
        />
        <Reading
          title={title}
          width={width}
          places={[
            ...line.map((point) => ({ x: point.x })),
            ...shelves.map(({ low: from, high: to }) => ({
              x: (lineWidth + plotWidth) / 2,
              y: y((from + to) / 2),
            })),
          ]}
          within={(px) =>
            px < lineWidth ? [0, days] : [days, days + shelves.length]
          }
          read={(i) =>
            i < days
              ? {
                  title: dateText(closes[i][0], language),
                  rows: [{ value: price(closes[i][1]) }],
                }
              : {
                  title: span(shelves[i - days].low, shelves[i - days].high),
                  rows: [
                    {
                      name: t('researchPage.block.traded'),
                      value: share(shelves[i - days].share),
                    },
                  ],
                }
          }
        >
          {(i) =>
            i < days ? (
              <Through
                x={line[i].x}
                width={width}
                height={height - BOTTOM}
                dots={[{ y: line[i].y, colour: 'var(--foreground)' }]}
              />
            ) : null
          }
        </Reading>
      </>
    )
  }

  return (
    <Column title={title} aside={besideTitle(of)}>
      <div ref={plot} className="rs-plot" style={{ height }}>
        {draw()}
      </div>
      <ul className="rs-ways" data-two="">
        <li>
          <b>
            <i
              className="rs-swatch"
              style={vars({ '--key-colour': 'var(--rs-1)' })}
              aria-hidden
            />
            {span(most[0], most[1])}
          </b>
          <p>{t('researchPage.block.mostTraded')}</p>
        </li>
        <li>
          <b>{span(busiest.low, busiest.high)}</b>
          <p>{t('researchPage.block.busiest')}</p>
        </li>
      </ul>
    </Column>
  )
}
