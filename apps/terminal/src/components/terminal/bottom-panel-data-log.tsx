// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useTranslation } from 'react-i18next'
import { useMemo } from 'react'
import { cn } from '@pairlens/ui'

import type { PluginCandle } from '@/hooks/use-candle-stream'
import { formatBookPrice } from '@/lib/format-price'
import { magnitudeFillColor } from '@/components/terminal/magnitude-intensity'
import { PANE_TABLE_BODY, Th } from '@/components/panes/pane-primitives'

const formatVolume = (value: number) =>
  value.toLocaleString(undefined, { maximumFractionDigits: 2 })

const two = (n: number) => String(n).padStart(2, '0')

const clockOf = (ts: number) => {
  const d = new Date(ts)
  return `${two(d.getHours())}:${two(d.getMinutes())}`
}

/** A bar of a day or longer is named by its date, a shorter one by the clock. */
const formatTime = (ts: number, daily: boolean, language: string) =>
  daily
    ? new Date(ts).toLocaleDateString(language, {
        day: 'numeric',
        month: 'short',
      })
    : clockOf(ts)

const DAY = 86_400_000

type BottomPanelDataLogProps = {
  candles: Array<PluginCandle>
  latestCandle: PluginCandle | null
}

/** The chart's last bars as numbers. */
export function BottomPanelDataLog({
  candles,
  latestCandle,
}: BottomPanelDataLogProps) {
  const { t, i18n } = useTranslation()
  const recentCandles = useMemo(() => candles.slice(-20).reverse(), [candles])
  const heaviest = Math.max(...recentCandles.map((c) => c.volume), 0)
  const daily =
    recentCandles.length > 1 && recentCandles[0].ts - recentCandles[1].ts >= DAY

  return (
    <div className="flex h-full gap-6 overflow-hidden">
      <div className="hidden w-32 shrink-0 flex-col overflow-hidden @xs/pane:flex @sm/pane:w-44">
        {latestCandle ? (
          <>
            <p
              className={cn(
                'font-display text-[26px] leading-none font-semibold tracking-[-0.04em] tabular-nums',
                latestCandle.close >= latestCandle.open
                  ? 'text-up'
                  : 'text-down',
              )}
            >
              {formatBookPrice(latestCandle.close)}
            </p>
            <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[12.5px] leading-[18px]">
              {(
                [
                  ['open', latestCandle.open],
                  ['high', latestCandle.high],
                  ['low', latestCandle.low],
                ] as const
              ).map(([key, value]) => (
                <div className="contents" key={key}>
                  <dt className="text-muted-foreground">
                    {t(`mobile.chart.inspect.${key}`)}
                  </dt>
                  <dd className="text-right font-mono text-xs leading-[18px]">
                    {formatBookPrice(value)}
                  </dd>
                </div>
              ))}
              <dt className="text-muted-foreground">
                {t('mobile.chart.inspect.vol')}
              </dt>
              <dd className="text-right font-mono text-xs leading-[18px]">
                {formatVolume(latestCandle.volume)}
              </dd>
            </dl>
          </>
        ) : (
          <p className="text-[12.5px] text-muted-foreground">
            {t('terminal.status.waitingData')}
          </p>
        )}
      </div>

      <div className="min-w-0 flex-1 overflow-auto">
        <table className="w-full text-xs">
          <thead>
            <tr>
              <Th>{t('positions.time')}</Th>
              <Th align="right">{t('mobile.chart.inspect.open')}</Th>
              <Th align="right">{t('mobile.chart.inspect.high')}</Th>
              <Th align="right">{t('mobile.chart.inspect.low')}</Th>
              <Th align="right">{t('mobile.chart.inspect.closePrice')}</Th>
              <Th align="right">{t('movers.columns.volume')}</Th>
            </tr>
          </thead>
          <tbody className={PANE_TABLE_BODY}>
            {recentCandles.map((candle) => {
              const isUp = candle.close >= candle.open
              return (
                <tr
                  key={candle.ts}
                  className="h-[22px] transition-colors hover:bg-raised"
                >
                  <td className="pr-3 text-muted-foreground">
                    {formatTime(candle.ts, daily, i18n.language)}
                  </td>
                  <td className="pr-3 text-right">
                    {formatBookPrice(candle.open)}
                  </td>
                  <td className="pr-3 text-right">
                    {formatBookPrice(candle.high)}
                  </td>
                  <td className="pr-3 text-right">
                    {formatBookPrice(candle.low)}
                  </td>
                  <td
                    className={cn(
                      'pr-3 text-right',
                      isUp ? 'text-up' : 'text-down',
                    )}
                  >
                    {formatBookPrice(candle.close)}
                  </td>
                  {/* How heavy the bar was, as a length, in the colour of the
                      way it went. Never the whole cell: a wall of tint says
                      nothing about which one stands out. */}
                  <td className="relative w-[18%] min-w-20 text-right">
                    <span
                      aria-hidden
                      className="absolute inset-y-px right-0 rounded-[4px]"
                      style={{
                        backgroundColor: magnitudeFillColor(
                          isUp ? 'up' : 'down',
                          0.2,
                        ),
                        width: `${heaviest > 0 ? Math.round((candle.volume / heaviest) * 100) : 0}%`,
                      }}
                    />
                    <span className="relative pr-1.5">
                      {formatVolume(candle.volume)}
                    </span>
                  </td>
                </tr>
              )
            })}
            {recentCandles.length === 0 && (
              <tr>
                <td
                  colSpan={6}
                  className="py-4 text-center font-sans text-muted-foreground"
                >
                  {t('terminal.status.noCandleData')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
