// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The same market on six timeframes, each in one word.
 *
 * What people do by clicking through 5m, 15m, 1h and 4h and trying to remember
 * the last one. A row puts its timeframe on the chart.
 */
import { useMemo } from 'react'
import { ArrowDownRight, ArrowRight, ArrowUpRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui/lib/utils'
import {
  Body,
  Foot,
  ForPair,
  Lead,
  Nothing,
  Plot,
  PlotCandles,
  Waiting,
  useCoinName,
  useScale,
} from './kit'
import type { Candle, Timeframe } from '@pairlens/shared/types'
import type { TimeframeRead, Trend } from '@/lib/market-read/timeframes'
import type { OnPair } from './kit'
import { PaneHeaderMetric } from '@/components/layout/pane-header-slot'
import { PANE_COLUMN_HEADER } from '@/components/panes/pane-primitives'
import { Shimmer } from '@/components/panes/pane-skeletons'
import { useChartService } from '@/hooks/use-chart-service'
import { useMarketCandleSets } from '@/hooks/use-market-candles'
import { usePaneVenue } from '@/hooks/use-pane-venue'
import { useMarketData } from '@/lib/market-data-provider'
import {
  TIMEFRAME_BARS,
  agreement,
  readTimeframe,
} from '@/lib/market-read/timeframes'
import { normalizePairKey } from '@/lib/pairs'

const LADDER: ReadonlyArray<Timeframe> = ['5m', '15m', '1h', '4h', '1d', '1w']

const GRID =
  'grid grid-cols-[34px_minmax(0,1fr)_minmax(70px,auto)_78px] items-center gap-2.5'

const TREND = {
  up: { icon: ArrowUpRight, tone: 'text-up-text', fill: 'bg-up' },
  down: { icon: ArrowDownRight, tone: 'text-down-text', fill: 'bg-down' },
  mixed: { icon: ArrowRight, tone: 'text-muted-foreground', fill: 'bg-raised' },
} satisfies Record<Trend, unknown>

export function TimeframesPane() {
  return <ForPair>{(on) => <Ladder {...on} />}</ForPair>
}

function Ladder({ market, pairKey }: OnPair) {
  const { t } = useTranslation()
  const { getTimeframes, pluginsReady } = useMarketData()
  const coin = useCoinName(market, pairKey)
  const venue = usePaneVenue(market)
  const chart = useChartService()

  const requests = useMemo(() => {
    const served = getTimeframes(market)
    return LADDER.filter((timeframe) => served.includes(timeframe)).map(
      (timeframe) => ({
        market,
        pair: pairKey,
        timeframe,
        bars: TIMEFRAME_BARS,
      }),
    )
  }, [getTimeframes, market, pairKey])
  const sets = useMarketCandleSets(requests)
  const rows = useMemo(
    () =>
      sets.map(({ candles, state, failed }, i) => ({
        timeframe: requests[i].timeframe,
        state,
        failed,
        read: readTimeframe(candles),
      })),
    [requests, sets],
  )

  const reads = rows.flatMap(({ read }) => (read ? [read] : []))
  if (reads.length === 0) {
    if (!pluginsReady || rows.some((row) => row.state === 'loading')) {
      return <Waiting rows={6} />
    }
    return (
      <Nothing
        body={t('marketRead.timeframes.noneBody')}
        title={t('marketRead.timeframes.noneTitle', { coin })}
      />
    )
  }
  const { side, count } = agreement(reads.map((read) => read.trend))
  const onChart =
    chart?.market === market &&
    normalizePairKey(chart.pair) === normalizePairKey(pairKey)
      ? chart
      : null

  return (
    <Body className="-mx-1.5 px-1.5">
      <PaneHeaderMetric>
        {t('marketRead.on', { coin, venue: venue.label })}
      </PaneHeaderMetric>
      <Lead>
        {side === 'mixed'
          ? t('marketRead.timeframes.noSide')
          : t(
              side === 'up'
                ? 'marketRead.timeframes.pointUp'
                : 'marketRead.timeframes.pointDown',
              { count, total: reads.length },
            )}
      </Lead>
      <div aria-hidden className="mt-2.5 mb-3 flex h-2 shrink-0 gap-[3px]">
        {rows.map(({ timeframe, read }) => (
          <i
            className={cn(
              'flex-1 rounded-[4px] transition-colors duration-300',
              TREND[read?.trend ?? 'mixed'].fill,
            )}
            key={timeframe}
          />
        ))}
      </div>
      <div className={cn(GRID, 'h-5 shrink-0', PANE_COLUMN_HEADER)}>
        <span />
        <span className="truncate">{t('marketRead.timeframes.candles')}</span>
        <span>{t('marketRead.timeframes.trend')}</span>
        <span>RSI</span>
      </div>
      {rows.map(({ timeframe, state, failed, read }) => (
        <Row
          key={timeframe}
          on={onChart?.timeframe === timeframe}
          onPick={
            onChart
              ? () => onChart.chartActions.setTimeframe(timeframe)
              : undefined
          }
          failed={failed}
          read={read}
          timeframe={timeframe}
          waiting={state === 'loading'}
        />
      ))}
      <Foot>
        {t('marketRead.timeframes.foot')}
        {onChart ? ` ${t('marketRead.timeframes.press')}` : ''}
      </Foot>
    </Body>
  )
}

function Row({
  timeframe,
  read,
  waiting,
  failed,
  on,
  onPick,
}: {
  timeframe: Timeframe
  read: TimeframeRead | null
  waiting: boolean
  failed: boolean
  /** It is the one on the chart. */
  on: boolean
  onPick?: () => void
}) {
  const { t } = useTranslation()
  const trend = TREND[read?.trend ?? 'mixed']
  const cells = (
    <>
      <b className="text-left text-[13px] leading-none font-semibold">
        {timeframe}
      </b>
      {read ? (
        <>
          <Candles candles={read.candles} />
          <span
            className={cn(
              'flex items-center gap-1 text-[13px] font-medium',
              trend.tone,
            )}
          >
            <trend.icon aria-hidden className="size-3.5" strokeWidth={2.25} />
            {t(`marketRead.timeframes.${read.trend}`)}
          </span>
          <span className="flex items-center gap-2">
            <span
              aria-hidden
              className="relative h-1 min-w-10 flex-1 rounded-full bg-raised"
            >
              {/* Under 30 and over 70 is where people look at it. */}
              <i className="absolute inset-y-0 left-0 w-[30%] rounded-l-full bg-key" />
              <i className="absolute inset-y-0 right-0 w-[30%] rounded-r-full bg-key" />
              <i
                className="absolute top-1/2 size-2 -translate-1/2 rounded-full bg-foreground transition-[left] duration-500"
                style={{ left: `${read.rsi}%` }}
              />
            </span>
            <span className="w-4 text-right font-mono text-xs tabular-nums">
              {Math.round(read.rsi)}
            </span>
          </span>
        </>
      ) : waiting ? (
        <Shimmer className="col-span-3 h-5" />
      ) : (
        <span className="col-span-3 text-left text-xs text-muted-foreground">
          {t(
            failed
              ? 'marketRead.timeframes.noAnswer'
              : 'marketRead.timeframes.tooYoung',
          )}
        </span>
      )}
    </>
  )
  const row = cn(GRID, '-mx-1.5 h-10 shrink-0 rounded-[9px] px-1.5')
  if (!onPick) return <div className={row}>{cells}</div>
  return (
    <button
      aria-pressed={on}
      className={cn(
        row,
        'cursor-pointer transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden',
        on ? 'bg-raised' : 'hover:bg-well',
      )}
      onClick={onPick}
      title={t('marketRead.timeframes.putOnChart', { timeframe })}
      type="button"
    >
      {cells}
    </button>
  )
}

function Candles({ candles }: { candles: ReadonlyArray<Candle> }) {
  const y = useScale(
    Math.min(...candles.map((candle) => candle.low)),
    Math.max(...candles.map((candle) => candle.high)),
    3,
  )
  return (
    <span aria-hidden className="relative block h-[30px]">
      <Plot>
        <PlotCandles candles={candles} y={y} />
      </Plot>
    </span>
  )
}
