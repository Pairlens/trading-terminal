// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The chart with the box the answer holds in.
 *
 * The box begins where the report was written and ends on its last day, so the
 * room to the right is the future. Candles that closed since are drawn inside
 * it: that is how you see whether the answer still stands.
 */
import { ArrowDown, ArrowUp, CalendarDays } from 'lucide-react'
import { useId, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import type { Timeframe } from '@pairlens/shared/types'

import type { Bar, ChartBlock, GoodUntil } from '@/lib/research/report'
import type { AskAbout } from '@/lib/research/ask'
import { useMarketData } from '@/lib/market-data-provider'
import { dateText, dayText } from '@/lib/format-time'
import { Column, useWidth, vars } from '@/components/research-page/kit'
import {
  priceText,
  tickText,
  whoseText,
} from '@/components/research-page/words'
import {
  Reading,
  Through,
  moveRow,
} from '@/components/research-page/blocks/reading'
import {
  pathOf,
  shortNumber,
  spread,
  ticksBetween,
} from '@/components/research-page/blocks/plot'

const RIGHT = 62
const BOTTOM = 24
const VOLUME = 48
/** The share of the width that is still to come. */
const FUTURE = 0.27
/** In a chat the box is the message, and the candles are where it came from. */
const FUTURE_SMALL = 0.52
const AVERAGE_COLOURS = [
  'var(--field-gold)',
  'var(--field-iris)',
  'var(--field-magenta)',
]

const FRAME_MS: Partial<Record<Timeframe, number>> = {
  '1h': 3_600_000,
  '4h': 14_400_000,
  '1d': 86_400_000,
}

/** What closed after the report was written. */
function useSince(
  about: AskAbout,
  block: ChartBlock,
  price: GoodUntil['price'],
) {
  const marketData = useMarketData()
  const last = block.bars.at(-1)?.[0] ?? 0
  const step = FRAME_MS[block.frame] ?? FRAME_MS['1d']!
  const ref = about.kind === 'one' ? about.ref : null
  const pair = price?.pair ?? (ref?.cls === 'prediction' ? null : ref?.id)
  const passed = Math.floor((Date.now() - last) / step) - 1
  return useQuery({
    queryKey: ['research-since', ref?.market, pair, block.frame, last],
    enabled: Boolean(ref && pair && passed > 0 && marketData?.pluginsReady),
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: async (): Promise<Array<Bar>> => {
      if (!ref || !pair) return []
      const bars = await marketData?.fetchHistory(
        ref.market,
        pair,
        block.frame,
        Math.min(passed + 2, 200),
      )
      return (bars ?? [])
        .filter(({ ts }) => ts > last)
        .sort((a, b) => a.ts - b.ts)
        .map(({ ts, open, high, low, close, volume }) => [
          ts,
          open,
          high,
          low,
          close,
          volume,
        ])
    },
  }).data
}

function Candle({
  bar: [, open, high, low, close],
  x,
  y,
  width,
}: {
  bar: Bar
  x: number
  y: (price: number) => number
  width: number
}) {
  const top = y(Math.max(open, close))
  return (
    <g fill={close >= open ? 'var(--up)' : 'var(--down)'}>
      <rect x={x - 0.5} y={y(high)} width={1} height={y(low) - y(high)} />
      <rect
        x={x - width / 2}
        y={top}
        width={width}
        height={Math.max(1, y(Math.min(open, close)) - top)}
        rx={Math.min(1, width / 4)}
      />
    </g>
  )
}

/** The candles, and the box that the answer holds in. */
export function ChartPlot({
  block,
  about,
  good,
  brief = false,
}: {
  block: ChartBlock
  about: AskAbout
  good?: GoodUntil
  /** On the card in a chat: the last weeks and the box. */
  brief?: boolean
}) {
  const { t, i18n } = useTranslation()
  const { language } = i18n
  const plot = useRef<HTMLDivElement>(null)
  const clip = useId()
  const width = useWidth(plot)
  const since = useSince(about, block, good?.price) ?? []
  const small = width < 520
  const height = brief ? 200 : small ? 270 : 370

  const { bars: all, averages, joined, labels, top, bottom } = block
  const volume = block.volume && !brief
  const bars = brief ? all.slice(-16) : small ? all.slice(-34) : all
  const last = bars.at(-1)
  const price = (value: number) =>
    about.kind === 'one' ? priceText(about.ref, value) : String(value)

  const said = `${labels.inside}. ${t('researchPage.block.above', { price: price(top) })}: ${labels.above}. ${t('researchPage.block.below', { price: price(bottom) })}: ${labels.below}.`

  const draw = () => {
    if (!last || width === 0) return null
    const plotWidth = width - RIGHT
    const nowX = plotWidth * (1 - (brief ? FUTURE_SMALL : FUTURE))
    const step = nowX / bars.length
    const x = (i: number) => (i + 0.5) * step
    const day = good?.day ?? last[0] + 14 * 86_400_000
    const later = (at: number) =>
      nowX +
      6 +
      Math.min(1, (at - last[0]) / Math.max(1, day - last[0])) *
        (plotWidth - nowX - 12)

    const shown = [...bars, ...since]
    const high = Math.max(top, ...shown.map((bar) => bar[2]))
    const low = Math.min(bottom, ...shown.map((bar) => bar[3]))
    const floor = height - BOTTOM - (volume ? VOLUME + 8 : 0)
    // Room above and under the box for the words that hang on its edges.
    const pad = 16
    const y = (value: number) =>
      pad + ((high - value) / (high - low || 1)) * (floor - pad * 2)

    const wide = Math.max(1.5, Math.min(11, step * 0.68))
    const gap =
      since.length > 1 ? later(since[1][0]) - later(since[0][0]) : step
    const newest = since.at(-1) ?? last
    const [yTop, yLast, yBottom] = spread(
      [y(top), y(newest[4]), y(bottom)],
      22,
      10,
      floor,
    )
    const tags = [yTop, yLast, yBottom]
    const most = Math.max(...bars.map((bar) => bar[5]), 1)
    const dayTicks = ticksBetween(0, bars.length - 1, small ? 2 : 4).map((i) =>
      Math.round(i),
    )

    return (
      <>
        <svg width={width} height={height} aria-hidden>
          <clipPath id={clip}>
            <rect x={0} y={0} width={nowX} height={floor} />
          </clipPath>
          {ticksBetween(low, high, small ? 4 : 6).map((value) => (
            <rect
              key={value}
              x={0}
              y={y(value)}
              width={plotWidth}
              height={1}
              fill="var(--pane-rule)"
              opacity={0.6}
            />
          ))}
          {volume
            ? bars.map((bar, i) => {
                const tall = (bar[5] / most) * VOLUME
                return (
                  <rect
                    key={bar[0]}
                    x={x(i) - wide / 2}
                    y={height - BOTTOM - tall}
                    width={wide}
                    height={tall}
                    rx={Math.min(1, wide / 4)}
                    fill="var(--raised)"
                  />
                )
              })
            : null}
          {averages.map(({ days, values }, i) => {
            const own = values.slice(-bars.length)
            return (
              <path
                key={days}
                d={pathOf(
                  own.flatMap((value, at) =>
                    value === null ? [] : [{ x: x(at), y: y(value) }],
                  ),
                )}
                fill="none"
                stroke={AVERAGE_COLOURS[i]}
                strokeWidth={1.75}
                clipPath={`url(#${clip})`}
              />
            )
          })}
          <rect
            x={nowX + 2}
            y={y(top)}
            width={plotWidth - nowX - 4}
            height={y(bottom) - y(top)}
            rx={7}
            fill="color-mix(in srgb, var(--section-research) 22%, transparent)"
            stroke="var(--section-research)"
            strokeWidth={2}
            strokeDasharray="6 5"
          />
          {bars.map((bar, i) => (
            <Candle key={bar[0]} bar={bar} x={x(i)} y={y} width={wide} />
          ))}
          {since.map((bar) => (
            <Candle
              key={bar[0]}
              bar={bar}
              x={later(bar[0])}
              y={y}
              width={Math.max(1.5, Math.min(wide, gap * 0.68))}
            />
          ))}
          {joined.length > 1 ? (
            <g fill="var(--section-research)">
              <path
                d={pathOf(
                  joined.flatMap(({ at, price: value }) => {
                    const i = bars.findIndex((bar) => bar[0] === at)
                    return i < 0 ? [] : [{ x: x(i), y: y(value) }]
                  }),
                )}
                fill="none"
                stroke="var(--section-research)"
                strokeWidth={2}
              />
              {joined.map(({ at, price: value }) => {
                const i = bars.findIndex((bar) => bar[0] === at)
                return i < 0 ? null : (
                  <circle
                    key={at}
                    cx={x(i)}
                    cy={y(value)}
                    r={4.5}
                    stroke="var(--card)"
                    strokeWidth={2}
                  />
                )
              })}
            </g>
          ) : null}
        </svg>

        {ticksBetween(low, high, small ? 4 : 6)
          .filter((value) => tags.every((tag) => Math.abs(tag - y(value)) > 17))
          .map((value) => (
            <span
              key={value}
              className="rs-tick"
              style={{ left: plotWidth + 10, top: y(value) }}
            >
              {tickText(price(value))}
            </span>
          ))}
        {[
          { at: yTop, value: top, tone: 'var(--section-research)' },
          { at: yBottom, value: bottom, tone: 'var(--section-research)' },
          {
            at: yLast,
            value: newest[4],
            tone:
              newest[4] >= newest[1] ? 'var(--up-fill)' : 'var(--down-fill)',
          },
        ].map(({ at, value, tone }, i) => (
          <span
            key={i}
            className="rs-tagged"
            style={{
              left: plotWidth + 4,
              top: at,
              background: tone,
              color: i === 2 ? 'var(--money-ink)' : 'var(--ink)',
            }}
          >
            {price(value)}
          </span>
        ))}

        {labels.above ? (
          <span
            className="rs-limit"
            style={{ right: RIGHT + 8, top: Math.max(14, y(top) - 19) }}
          >
            <ArrowUp size={13} strokeWidth={2.4} aria-hidden />
            {labels.above}
          </span>
        ) : null}
        {labels.below ? (
          <span
            className="rs-limit"
            style={{
              right: RIGHT + 8,
              top: Math.min(height - 14, y(bottom) + 19),
            }}
          >
            <ArrowDown size={13} strokeWidth={2.4} aria-hidden />
            {labels.below}
          </span>
        ) : null}
        {labels.inside && since.length < 3 && y(bottom) - y(top) > 30 ? (
          <span
            className="rs-inside"
            style={{
              left: nowX + 14,
              top: (y(top) + y(bottom)) / 2,
              maxWidth: plotWidth - nowX - 24,
              whiteSpace: 'normal',
              transform: 'translateY(-50%)',
            }}
          >
            {labels.inside}
          </span>
        ) : null}

        {dayTicks.map((i) =>
          bars[i] && x(i) > 24 && x(i) < nowX - 20 ? (
            <span
              key={i}
              className="rs-tick"
              data-x=""
              style={{ left: x(i), top: height - 12 }}
            >
              {shortDay(bars[i][0], language)}
            </span>
          ) : null,
        )}
        <span
          className="rs-tagged"
          style={{
            right: RIGHT + 2,
            top: height - 7,
            background: 'var(--section-research)',
            color: 'var(--ink)',
          }}
        >
          {shortDay(day, language)}
        </span>
        {volume ? (
          <span
            className="rs-tick"
            style={{ left: 2, top: height - BOTTOM - VOLUME - 4 }}
          >
            {t('researchPage.block.traded')}
          </span>
        ) : null}
        {brief ? null : (
          <Reading
            title={said}
            width={width}
            places={shown.map((bar, i) => ({
              x: i < bars.length ? x(i) : later(bar[0]),
            }))}
            read={(i) => {
              const [at, open, , , close] = shown[i]
              return {
                title: momentText(at, block.frame, language),
                rows: [
                  { name: t('researchPage.block.close'), value: price(close) },
                  moveRow(((close - open) / open) * 100, {
                    name: t('researchPage.block.candle'),
                    digits: 2,
                  }),
                  ...(volume
                    ? [
                        {
                          name: t('researchPage.block.traded'),
                          value: shortNumber(shown[i][5], language),
                        },
                      ]
                    : []),
                ],
              }
            }}
          >
            {(i) => (
              <Through
                x={i < bars.length ? x(i) : later(shown[i][0])}
                width={width}
                height={height - BOTTOM}
              />
            )}
          </Reading>
        )}
      </>
    )
  }

  return (
    <div
      ref={plot}
      className="rs-plot"
      style={{ height }}
      // Where it can be read bar by bar, that is what carries the words.
      role={brief ? 'img' : undefined}
      aria-label={brief ? said : undefined}
    >
      {draw()}
    </div>
  )
}

export function ChartView({
  block,
  about,
  good,
  left,
}: {
  block: ChartBlock
  about: AskAbout
  good?: GoodUntil
  /** A candle closed outside the box since. */
  left: boolean
}) {
  const { t, i18n } = useTranslation()
  const { averages, top, bottom, frame, of } = block
  const price = (value: number) =>
    about.kind === 'one' ? priceText(about.ref, value) : String(value)

  return (
    <Column
      title={
        of
          ? whoseText(of)
          : t(left ? 'researchPage.good.left' : 'researchPage.good.holds')
      }
      aside={t('researchPage.block.candles', { frame })}
    >
      <ChartPlot block={block} about={about} good={good} />
      {averages.length > 0 ? (
        <p className="rs-keys">
          {averages.map(({ days }, i) => (
            <span key={days}>
              <i style={vars({ '--key-colour': AVERAGE_COLOURS[i] })} />
              {t('researchPage.block.average', { days })}
            </span>
          ))}
        </p>
      ) : null}
      <ul className="rs-ways">
        <li>
          <b>
            <ArrowUp size={15} strokeWidth={2.4} aria-hidden />
            {t('researchPage.block.above', { price: price(top) })}
          </b>
          <p>{block.above}</p>
        </li>
        <li>
          <b>
            <ArrowDown size={15} strokeWidth={2.4} aria-hidden />
            {t('researchPage.block.below', { price: price(bottom) })}
          </b>
          <p>{block.below}</p>
        </li>
        {good ? (
          <li>
            <b>
              <CalendarDays size={15} strokeWidth={2.1} aria-hidden />
              {dayText(good.day, i18n.language)}
            </b>
            <p>{block.onDay || t('researchPage.block.until')}</p>
          </li>
        ) : null}
      </ul>
    </Column>
  )
}

const shortDay = (at: number, language: string) =>
  new Intl.DateTimeFormat(language, { day: 'numeric', month: 'short' }).format(
    at,
  )

/** The day of a candle, and the hour of one that is shorter than a day. */
const momentText = (at: number, frame: Timeframe, language: string) =>
  frame === '1d'
    ? dateText(at, language)
    : new Intl.DateTimeFormat(language, {
        day: 'numeric',
        month: 'long',
        hour: '2-digit',
        minute: '2-digit',
      }).format(at)
