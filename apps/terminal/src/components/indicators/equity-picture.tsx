// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the money became: the strategy against buying and holding over the same
 * candles, the stretch where it lost the most, and every trade under it. Point
 * anywhere to read that candle and the trade it was in.
 */
import { memo, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'

import { shareText } from './knob-tiles'
import type { PointerEvent } from 'react'
import type { ChartBar } from '@pairlens/fast-financial-charts/types'
import type {
  BacktestExitReason,
  BacktestResult,
  BacktestTrade,
} from '@/lib/indicators/backtest'
import type { CustomIndicatorStrategySpec } from '@pairlens/shared/plugin-types'
import { niceTicks } from '@/components/bots/trade-picture'
import { quoteMoney } from '@/lib/bots/quote-money'
import { formatMove, moveClass } from '@/lib/format-move'
import { shortMoment } from '@/lib/format-time'

/**
 * Why a trade closed is the first question a stop raises, and the answer is
 * what tells a strategy that was wrong from one that was stopped out early.
 */
export const EXIT_REASONS: Record<BacktestExitReason, string> = {
  signal: 'indicatorsPage.backtestExitSignal',
  'stop-loss': 'indicatorsPage.backtestExitStopLoss',
  'take-profit': 'indicatorsPage.backtestExitTakeProfit',
  'trailing-stop': 'indicatorsPage.backtestExitTrailingStop',
  'max-bars': 'indicatorsPage.backtestExitMaxBars',
  open: 'indicatorsPage.backtestExitOpen',
}

const HEIGHT = 300
/** The room a trade's bar has on each side of the line. */
const TRADE_HEIGHT = 36

/** From the peak the biggest fall started at, to its lowest point. */
export function worstFall(drawdown: Float64Array): [number, number] | null {
  let bottom = 0
  for (let i = 1; i < drawdown.length; i += 1) {
    if (drawdown[i] > drawdown[bottom]) bottom = i
  }
  if (!(drawdown[bottom] > 0)) return null
  let peak = bottom
  while (peak > 0 && drawdown[peak] > 0) peak -= 1
  return [peak, bottom]
}

const linePath = (
  values: ArrayLike<number>,
  y: (value: number) => number,
): string => {
  let path = ''
  for (let i = 0; i < values.length; i += 1) {
    path += `${i ? 'L' : 'M'}${i + 0.5} ${y(values[i]).toFixed(1)}`
  }
  return path
}

export const EquityPicture = memo(function EquityPicture({
  bars,
  result,
  spec,
  quote,
}: {
  bars: ReadonlyArray<ChartBar>
  result: BacktestResult
  spec: CustomIndicatorStrategySpec
  quote: string
}) {
  const { t, i18n } = useTranslation()
  const [at, setAt] = useState<number | null>(null)
  const { equity, drawdown, stats, trades } = result
  const count = bars.length
  const start = stats.initialCapital

  const held = useMemo(
    () => bars.map((bar) => (start * bar.close) / bars[0].open),
    [bars, start],
  )
  const [low, high] = useMemo(() => {
    let lo = Infinity
    let hi = -Infinity
    for (let i = 0; i < count; i += 1) {
      lo = Math.min(lo, equity[i], held[i])
      hi = Math.max(hi, equity[i], held[i])
    }
    const pad = (hi - lo || start * 0.02) * 0.06
    return [lo - pad, hi + pad]
  }, [count, equity, held, start])
  const y = (value: number) => ((high - value) / (high - low)) * HEIGHT
  const x = (index: number) => ((index + 0.5) / count) * 100

  const fall = useMemo(() => worstFall(drawdown), [drawdown])
  const ticks = niceTicks(low, high, 5).filter((tick) => {
    const share = y(tick) / HEIGHT
    return share > 0.03 && share < 0.97
  })
  const most = Math.max(1e-9, ...trades.map((trade) => Math.abs(trade.pnl)))
  const money = (value: number) => quoteMoney(value, quote, { whole: true })

  const point = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    const share = (event.clientX - box.left) / box.width
    setAt(Math.max(0, Math.min(count - 1, Math.floor(share * count))))
  }
  const index = at === null ? null : Math.min(at, count - 1)
  const trade =
    index === null
      ? undefined
      : trades.find(
          (one) =>
            one.entryIndex <= index && (one.exitIndex ?? count - 1) >= index,
        )

  return (
    <div className="flex min-h-0 flex-1 flex-col pt-3.5 select-none">
      <div className="flex min-h-5 flex-wrap items-center gap-x-[18px] gap-y-1 pr-[66px] pl-6 text-[13px] text-muted-foreground tabular-nums">
        <span>
          <i className="mr-[7px] inline-block h-[5px] w-4 rounded-[3px] bg-(--section-indicators) align-[2px]" />
          {t('indicatorsPage.thisStrategy')}
          {index === null ? null : (
            <b className="ml-1.5 font-semibold text-foreground">
              {money(equity[index])}
            </b>
          )}
        </span>
        <span>
          <i className="mr-[7px] inline-block h-[5px] w-4 rounded-[3px] bg-lip align-[2px]" />
          {t('indicatorsPage.backtestBuyHold')}
          {index === null ? null : (
            <b className="ml-1.5 font-semibold text-foreground">
              {money(held[index])}
            </b>
          )}
        </span>
        <span className="ml-auto truncate">
          {index === null ? (
            spec.slippage > 0 ? (
              t('indicatorsPage.startFeeSlippage', {
                amount: money(start),
                fee: shareText(spec.fee),
                slippage: shareText(spec.slippage),
              })
            ) : (
              t('indicatorsPage.startAndFee', {
                amount: money(start),
                fee: shareText(spec.fee),
              })
            )
          ) : (
            <>
              {trade ? <TradeWords trade={trade} /> : null}
              <span className="ml-3">
                {shortMoment(bars[index].ts, i18n.language)}
              </span>
            </>
          )}
        </span>
      </div>

      <div
        className="flex min-h-0 flex-1 cursor-crosshair flex-col pt-2.5 pr-[66px] pl-6"
        onPointerLeave={() => setAt(null)}
      >
        <div
          role="img"
          aria-label={t('indicatorsPage.equityLabel', { amount: money(start) })}
          className="relative min-h-[170px] flex-1"
          onPointerMove={point}
        >
          {fall ? (
            <div
              className="absolute inset-y-0 rounded-pick bg-down-wash"
              style={{
                left: `${x(fall[0])}%`,
                width: `${x(fall[1]) - x(fall[0])}%`,
              }}
            >
              <span
                className={cn(
                  'absolute bottom-[9px] z-10 rounded-pick bg-down-fill px-[9px] py-1.5 text-[12.5px] leading-none font-semibold whitespace-nowrap text-money-ink',
                  x(fall[1]) > 78 && x(fall[1]) - x(fall[0]) < 24
                    ? 'right-2.5'
                    : 'left-2.5',
                )}
              >
                {t('indicatorsPage.drawdownLabel', {
                  share: formatMove(-stats.maxDrawdownPercent * 100, 1),
                })}
              </span>
            </div>
          ) : null}
          <svg
            aria-hidden
            viewBox={`0 0 ${count} ${HEIGHT}`}
            preserveAspectRatio="none"
            className="absolute inset-0 size-full overflow-visible"
            fill="none"
            strokeLinejoin="round"
          >
            <path
              d={`M0 ${y(start).toFixed(1)}H${count}`}
              vectorEffect="non-scaling-stroke"
              strokeWidth={1}
              strokeDasharray="2 5"
              className="stroke-lip"
            />
            <path
              d={linePath(held, y)}
              vectorEffect="non-scaling-stroke"
              strokeWidth={2.5}
              className="stroke-lip"
            />
            <path
              d={linePath(equity, y)}
              vectorEffect="non-scaling-stroke"
              strokeWidth={4.5}
              className="stroke-(--section-indicators)"
            />
          </svg>
          {index === null ? null : <Here at={x(index)} />}
          {ticks.map((tick) => (
            <span
              key={tick}
              className="absolute left-[calc(100%+8px)] -translate-y-1/2 font-mono text-[11.5px] leading-none whitespace-nowrap text-muted-foreground"
              style={{ top: `${(y(tick) / HEIGHT) * 100}%` }}
            >
              {money(tick)}
            </span>
          ))}
        </div>
        <div
          role="img"
          aria-label={t('indicatorsPage.tradesLabel')}
          className="relative mt-2.5 h-[88px] shrink-0 border-t border-key"
          onPointerMove={point}
        >
          {trades.map((one) => {
            const end = one.exitIndex ?? count - 1
            const won = one.pnl > 0
            return (
              <i
                key={one.entryIndex}
                className={cn(
                  'absolute min-w-[3px] rounded-[3px] transition-opacity',
                  one.exitIndex === null
                    ? 'bg-key'
                    : won
                      ? 'bg-up-fill'
                      : 'bg-down-fill',
                  trade && trade !== one && 'opacity-35',
                )}
                style={{
                  left: `${x(one.entryIndex)}%`,
                  width: `max(3px, calc(${x(end) - x(one.entryIndex)}% - 1px))`,
                  [won ? 'bottom' : 'top']: '50%',
                  height: Math.max(
                    3,
                    (Math.abs(one.pnl) / most) * TRADE_HEIGHT,
                  ),
                }}
              />
            )
          })}
          {index === null ? null : <Here at={x(index)} />}
        </div>
      </div>
    </div>
  )
})

function Here({ at }: { at: number }) {
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute inset-y-0 w-px bg-foreground/45"
      style={{ left: `${at}%` }}
    />
  )
}

/** "Long, Stop loss, -2.10%, 8 bars". */
export function TradeWords({ trade }: { trade: BacktestTrade }) {
  const { t } = useTranslation()
  return (
    <>
      {t(
        trade.direction === 'long'
          ? 'indicatorsPage.backtestLong'
          : 'indicatorsPage.backtestShort',
      )}
      {', '}
      {t(EXIT_REASONS[trade.exitReason])}
      {', '}
      <b className={cn('font-semibold', moveClass(trade.pnlPercent * 100))}>
        {formatMove(trade.pnlPercent * 100)}
      </b>
      {', '}
      {t('indicatorsPage.heldBars', { count: trade.bars })}
    </>
  )
}
