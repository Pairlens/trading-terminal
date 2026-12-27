// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What this month, this weekday or this hour usually does.
 *
 * It counts before it averages: "2 of 8 ended higher" is a sentence anybody
 * can weigh, and it says how little there is to go on in the same breath.
 */
import { useMemo, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui/lib/utils'
import {
  Body,
  Choices,
  Foot,
  ForPair,
  Lead,
  Nothing,
  Say,
  Waiting,
  useCoinName,
} from './kit'
import type { Candle } from '@pairlens/shared/types'
import type { MonthSeason, SeasonStat } from '@/lib/market-read/seasonality'
import type { OnPair } from './kit'
import { PaneHeaderMetric } from '@/components/layout/pane-header-slot'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { useMarketCandles } from '@/hooks/use-market-candles'
import { usePersistedState } from '@/hooks/use-persisted-state'
import { useRoom } from '@/hooks/use-room'
import { useMonths } from '@/hooks/use-season'
import { formatMove, moveClass } from '@/lib/format-move'
import { clockTime } from '@/lib/format-time'
import {
  hourSeason,
  mondayFirst,
  monthSeason,
  weekdaySeason,
} from '@/lib/market-read/seasonality'
import { isDexPairKey } from '@/lib/pairs'

type Kind = 'months' | 'weekdays' | 'hours'

const DAY_MS = 86_400_000
/** Fewer than this is a run of luck, not a habit. */
const LEAST = { months: 3, weekdays: 28, hours: 72 }

export function SeasonalityPane() {
  return <ForPair>{(on) => <Seasons {...on} />}</ForPair>
}

function Seasons({ market, pairKey }: OnPair) {
  const { t } = useTranslation()
  const [ref, roomy] = useRoom({ width: 560 })
  const [wanted, setWanted] = usePersistedState<Kind>(
    'seasonality.by',
    'months',
  )
  // Nobody keeps more than half a year of a token.
  const onChain = isDexPairKey(pairKey)
  const kinds: Array<Kind> = onChain
    ? ['weekdays', 'hours']
    : ['months', 'weekdays', 'hours']
  const kind = kinds.includes(wanted) ? wanted : kinds[0]

  const shared = { market, pairKey, roomy }
  const choices = (
    <Choices
      className="mb-3"
      label={t('marketRead.seasonality.by')}
      onChange={setWanted}
      options={kinds.map((value) => ({
        value,
        label: t(`marketRead.seasonality.${value}`),
      }))}
      value={kind}
    />
  )
  return (
    <div className="h-full min-h-0" ref={ref}>
      {kind === 'months' ? (
        <Months {...shared}>{choices}</Months>
      ) : kind === 'weekdays' ? (
        <Weekdays {...shared}>{choices}</Weekdays>
      ) : (
        <Hours {...shared}>{choices}</Hours>
      )}
    </div>
  )
}

type ViewProps = OnPair & { roomy: boolean; children: React.ReactNode }

function Months({ market, pairKey, roomy, children }: ViewProps) {
  const { t, i18n } = useTranslation()
  const coin = useCoinName(market, pairKey)
  const venueLabel = useVenueLabel()
  const { candles, state, lender } = useMonths(market, pairKey, true)
  const today = new Date().getUTCMonth()
  const [picked, setPicked] = useState<number | null>(null)
  const season = useMemo(() => monthSeason(candles, Date.now()), [candles])
  const names = useMemo(
    () => ({
      long: monthNames(i18n.language, 'long'),
      // Twelve columns in a narrow panel leave room for one letter.
      short: monthNames(i18n.language, roomy ? 'short' : 'narrow'),
    }),
    [i18n.language, roomy],
  )

  if (state === 'loading') return <Pending>{children}</Pending>
  if (candles.length <= LEAST.months) {
    return <TooYoung coin={coin}>{children}</TooYoung>
  }
  const at = picked ?? today
  const stat = season.stats[at]
  const from = season.years.at(-1)
  return (
    <Frame
      choices={children}
      foot={
        <>
          {t('marketRead.seasonality.monthsFoot')}{' '}
          {lender &&
            t('marketRead.seasonality.lent', {
              venue: venueLabel(market),
              lender: venueLabel(lender),
            })}
        </>
      }
      metric={t('marketRead.seasonality.since', { year: from })}
      roomy={roomy}
      say={
        <>
          <Counted
            digits={1}
            i18nKey="marketRead.seasonality.monthSay"
            name={names.long[at]}
            stat={stat}
          />
          {at === today && season.running && (
            <>
              {' '}
              <Trans
                components={{ move: <Move value={season.running.move} /> }}
                i18nKey="marketRead.seasonality.soFar"
              />
            </>
          )}
        </>
      }
      stat={stat}
    >
      <Bars
        at={at}
        inset={roomy ? 44 : 20}
        labels={names.short}
        names={names.long}
        now={today}
        onPick={setPicked}
        values={season.stats.map((one) => one?.move ?? null)}
      />
      <Years
        at={at}
        names={names.long}
        onPick={setPicked}
        roomy={roomy}
        season={season}
      />
    </Frame>
  )
}

function Weekdays({ market, pairKey, roomy, children }: ViewProps) {
  const { t, i18n } = useTranslation()
  const coin = useCoinName(market, pairKey)
  const venueLabel = useVenueLabel()
  const request = useMemo(
    () => ({ market, pair: pairKey, timeframe: '1d' as const, bars: 400 }),
    [market, pairKey],
  )
  const { candles, state } = useMarketCandles(request)
  const today = mondayFirst(new Date().getUTCDay())
  const [picked, setPicked] = useState<number | null>(null)
  const stats = useMemo(() => weekdaySeason(candles, Date.now()), [candles])
  const names = useMemo(
    () => ({
      long: weekdayNames(i18n.language, 'long'),
      short: weekdayNames(i18n.language, 'short'),
    }),
    [i18n.language],
  )

  if (state === 'loading') return <Pending>{children}</Pending>
  if (candles.length < LEAST.weekdays) {
    return <TooYoung coin={coin}>{children}</TooYoung>
  }
  const at = picked ?? today
  return (
    <Frame
      choices={children}
      foot={t('marketRead.seasonality.weekdaysFoot', {
        coin,
        venue: venueLabel(market),
        time: clockTime(candles[candles.length - 1].ts, i18n.language),
      })}
      metric={t('marketRead.seasonality.lastWeeks', {
        count: Math.floor(candles.length / 7),
      })}
      roomy={roomy}
      say={
        <Counted
          digits={2}
          i18nKey="marketRead.seasonality.weekdaySay"
          name={names.long[at]}
          stat={stats[at]}
        />
      }
      stat={stats[at]}
    >
      <Bars
        at={at}
        labels={names.short}
        names={names.long}
        now={today}
        onPick={setPicked}
        tall
        values={stats.map((one) => one?.move ?? null)}
      />
    </Frame>
  )
}

function Hours({ market, pairKey, roomy, children }: ViewProps) {
  const { t } = useTranslation()
  const coin = useCoinName(market, pairKey)
  const venueLabel = useVenueLabel()
  const request = useMemo(
    () => ({ market, pair: pairKey, timeframe: '1h' as const, bars: 800 }),
    [market, pairKey],
  )
  const { candles, state } = useMarketCandles(request)
  const clock = new Date()
  const today = clock.getHours()
  const [picked, setPicked] = useState<number | null>(null)
  const offset = -clock.getTimezoneOffset()
  const ranges = useMemo(
    () => hourSeason(candles, Date.now(), offset),
    [candles, offset],
  )

  if (state === 'loading') return <Pending>{children}</Pending>
  if (candles.length < LEAST.hours) {
    return <TooYoung coin={coin}>{children}</TooYoung>
  }
  const at = picked ?? today
  const hour = (value: number) => `${String(value % 24).padStart(2, '0')}:00`
  const names = ranges.map((_, i) => hour(i))
  return (
    <Frame
      choices={children}
      foot={t('marketRead.seasonality.hoursFoot', {
        coin,
        venue: venueLabel(market),
        count: Math.round(spanDays(candles)),
      })}
      lead={
        ranges[at] === null
          ? t('marketRead.seasonality.never')
          : `${ranges[at].toFixed(2)}%`
      }
      metric={t('marketRead.seasonality.yourTime')}
      roomy={roomy}
      say={t(
        at === today
          ? 'marketRead.seasonality.hourNow'
          : 'marketRead.seasonality.hourSay',
        { coin, from: hour(at), to: hour(at + 1) },
      )}
    >
      <Bars
        at={at}
        labels={names.map((name, i) => {
          const every = roomy ? 2 : 4
          const near = i !== at && Math.abs(i - at) < every - 1
          return i === at || (i % every === 0 && !near) ? name.slice(0, 2) : ''
        })}
        names={names}
        neutral
        now={today}
        onPick={setPicked}
        tall
        values={ranges}
      />
    </Frame>
  )
}

function Frame({
  choices,
  metric,
  stat,
  lead,
  say,
  foot,
  roomy,
  children,
}: {
  choices: React.ReactNode
  metric: string
  stat?: SeasonStat | null
  lead?: string
  say: React.ReactNode
  foot: React.ReactNode
  roomy: boolean
  children: React.ReactNode
}) {
  const { t } = useTranslation()
  const answer = (
    <>
      {choices}
      <Lead>
        {lead ??
          (stat
            ? t('marketRead.seasonality.of', { up: stat.up, of: stat.of })
            : t('marketRead.seasonality.never'))}
      </Lead>
      <Say>{say}</Say>
    </>
  )
  return (
    <>
      <PaneHeaderMetric>{metric}</PaneHeaderMetric>
      {roomy ? (
        <div className="grid h-full min-h-0 grid-cols-[264px_minmax(0,1fr)] gap-5">
          <Body>
            {answer}
            <Foot>{foot}</Foot>
          </Body>
          <Body>{children}</Body>
        </div>
      ) : (
        <Body>
          {answer}
          <div className="mt-3.5 shrink-0">{children}</div>
          <Foot>{foot}</Foot>
        </Body>
      )}
    </>
  )
}

function Counted({
  stat,
  name,
  digits,
  i18nKey,
}: {
  stat: SeasonStat | null
  name: string
  digits: number
  i18nKey: string
}) {
  const { t } = useTranslation()
  if (!stat) return t('marketRead.seasonality.neverSay', { name })
  return (
    <Trans
      components={{ move: <Move digits={digits} value={stat.move} /> }}
      i18nKey={i18nKey}
      values={{ name }}
    />
  )
}

function Move({ value, digits = 1 }: { value: number; digits?: number }) {
  return (
    <span className={cn('font-mono tabular-nums', moveClass(value, digits))}>
      {formatMove(value, digits)}
    </span>
  )
}

/** A bar for each, up from the middle or down from it. */
function Bars({
  values,
  labels,
  names,
  at,
  now,
  onPick,
  inset = 0,
  tall = false,
  neutral = false,
}: {
  values: ReadonlyArray<number | null>
  labels: ReadonlyArray<string>
  names: ReadonlyArray<string>
  at: number
  now: number
  onPick: (index: number) => void
  /** So that a column stands over the same column of the table below. */
  inset?: number
  tall?: boolean
  /** A distance, which goes neither way: from the floor, and in no colour. */
  neutral?: boolean
}) {
  const most = Math.max(...values.map((value) => Math.abs(value ?? 0)), 1e-9)
  return (
    <div
      className="grid shrink-0 gap-0.5"
      style={{
        gridTemplateColumns: `repeat(${values.length}, minmax(0, 1fr))`,
        paddingLeft: inset,
      }}
    >
      {values.map((value, i) => {
        const share = Math.max(2, (Math.abs(value ?? 0) / most) * 100)
        const up = (value ?? 0) >= 0
        return (
          <button
            aria-label={
              value === null
                ? names[i]
                : `${names[i]}: ${neutral ? `${value.toFixed(2)}%` : formatMove(value)}`
            }
            aria-pressed={i === at}
            className={cn(
              'flex min-w-0 cursor-pointer flex-col items-center gap-1 rounded-[7px] pt-1 pb-1.5 transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden',
              i === at ? 'bg-raised' : 'hover:bg-well',
            )}
            key={names[i]}
            onClick={() => onPick(i)}
            type="button"
          >
            <span className={cn('relative w-full', tall ? 'h-28' : 'h-[76px]')}>
              {value !== null && (
                <i
                  className={cn(
                    'absolute left-1/2 w-[62%] max-w-[26px] -translate-x-1/2 rounded-[3px] transition-[height] duration-300',
                    neutral
                      ? 'bottom-0 bg-muted-foreground'
                      : up
                        ? 'bottom-1/2 bg-up'
                        : 'top-1/2 bg-down',
                  )}
                  style={{
                    height: `${neutral ? share * 0.94 : share * 0.47}%`,
                  }}
                />
              )}
            </span>
            <span
              className={cn(
                'h-3 max-w-full overflow-hidden text-[11px] leading-3 whitespace-nowrap',
                i === now
                  ? 'font-bold text-foreground'
                  : i === at
                    ? 'font-medium text-foreground'
                    : 'font-medium text-muted-foreground',
              )}
            >
              {labels[i]}
            </span>
          </button>
        )
      })}
    </div>
  )
}

/** Every month there was, a year in each row. */
function Years({
  season,
  names,
  at,
  onPick,
  roomy,
}: {
  season: MonthSeason
  names: ReadonlyArray<string>
  at: number
  onPick: (month: number) => void
  roomy: boolean
}) {
  const { t } = useTranslation()
  const cells = new Map(
    season.cells.map((cell) => [`${cell.year} ${cell.month}`, cell.move]),
  )
  return (
    <div className="mt-2 grid shrink-0 gap-0.5">
      {season.years.map((year) => (
        <div
          className="grid items-center gap-0.5"
          key={year}
          style={{
            gridTemplateColumns: `${roomy ? 42 : 18}px repeat(12, minmax(0, 1fr))`,
          }}
        >
          <span className="font-mono text-[10.5px] text-muted-foreground tabular-nums">
            {roomy ? year : String(year).slice(2)}
          </span>
          {names.map((name, month) => {
            const move = cells.get(`${year} ${month}`)
            const share =
              move === undefined ? 0 : Math.min(78, 12 + Math.abs(move) * 1.9)
            return (
              <button
                className={cn(
                  'flex h-[18px] cursor-pointer items-center justify-center rounded-[4px] font-mono text-[11px] leading-none font-medium text-foreground tabular-nums',
                  month === at &&
                    'outline-[1.5px] -outline-offset-1 outline-foreground',
                )}
                key={name}
                onClick={() => onPick(month)}
                style={{
                  background: `color-mix(in srgb, var(--${(move ?? 0) >= 0 ? 'up' : 'down'}) ${share}%, var(--card))`,
                }}
                tabIndex={-1}
                title={
                  move === undefined
                    ? t('marketRead.seasonality.cellNone', { name, year })
                    : `${name} ${year}: ${formatMove(move, 1)}`
                }
                type="button"
              >
                {roomy && move !== undefined
                  ? formatMove(move, 0).replace('%', '')
                  : null}
              </button>
            )
          })}
        </div>
      ))}
    </div>
  )
}

function Pending({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      {children}
      <Waiting rows={4} />
    </div>
  )
}

function TooYoung({
  coin,
  children,
}: {
  coin: string
  children: React.ReactNode
}) {
  const { t } = useTranslation()
  return (
    <div className="flex h-full min-h-0 flex-col">
      {children}
      <div className="min-h-0 flex-1">
        <Nothing
          body={t('marketRead.seasonality.youngBody')}
          title={t('marketRead.seasonality.youngTitle', { coin })}
        />
      </div>
    </div>
  )
}

function useVenueLabel(): (market: string) => string {
  const { markets } = useAvailableMarkets()
  return (market) =>
    markets.find((option) => option.value === market)?.label ?? market
}

const spanDays = (candles: ReadonlyArray<Candle>) =>
  candles.length < 2
    ? 0
    : (candles[candles.length - 1].ts - candles[0].ts) / DAY_MS

function monthNames(
  language: string,
  width: 'long' | 'short' | 'narrow',
): Array<string> {
  const format = new Intl.DateTimeFormat(language, {
    month: width,
    timeZone: 'UTC',
  })
  return Array.from({ length: 12 }, (_, month) =>
    format.format(Date.UTC(2024, month, 15)),
  )
}

/** Monday first, like the bars. */
function weekdayNames(
  language: string,
  width: 'long' | 'short',
): Array<string> {
  const format = new Intl.DateTimeFormat(language, {
    weekday: width,
    timeZone: 'UTC',
  })
  // 1 January 2024 was a Monday.
  return Array.from({ length: 7 }, (_, day) =>
    format.format(Date.UTC(2024, 0, 1 + day, 12)),
  )
}
