// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What one bot has done, drawn: its trades on the price, or one of its three
 * running totals.
 *
 * The trades come first because they answer what a total cannot: where it was
 * wrong. The totals are picks on the same card, not three more charts under
 * it.
 */
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { memo, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'

import { bucketBotDays, buildBotSeries } from './bot-series'
import { TradePicture } from './trade-picture'
import { TotalLine, TradesPerDay } from './bot-totals'
import { candleMs } from './use-bot-rehearsal'
import type { BotDefinition } from '@pairlens/bot-engine/types'
import type { PictureTrade } from './trade-picture'
import type { BotRunState } from '@/stores/bot-runs-store'
import { PICK, PICK_ON } from '@/components/chrome/picks'
import { quoteMoney, quoteOf } from '@/lib/bots/quote-money'
import { formatTokenPrice } from '@/lib/format-price'
import { shortMoment } from '@/lib/format-time'
import { fetchHistoryDepth } from '@/lib/indicators/fetch-depth'
import { useMarketData } from '@/lib/market-data-provider'
import { usePairlens } from '@/lib/pairlens-provider'

const VIEWS = [
  ['trades', 'botsPage.tabTrades'],
  ['pnl', 'botsPage.chartPnlTitle'],
  ['volume', 'botsPage.chartVolumeTitle'],
  ['days', 'botsPage.chartTradesTitle'],
] as const
type View = (typeof VIEWS)[number][0]

/** More candles than this is more than the card has pixels for. */
const MOST_CANDLES = 900
/** What to show of the price before a bot has traded. */
const QUIET_CANDLES = 120

/** The stretch of time a bot's record covers, with a little room before it. */
export function recordSpan(
  run: Pick<BotRunState, 'trades' | 'lastBarTs' | 'startedAt' | 'position'>,
  timeframe: string,
  now: number,
): [number, number] {
  const candle = candleMs(timeframe)
  let first = Infinity
  let last = run.lastBarTs ?? 0
  for (const trade of run.trades) {
    first = Math.min(first, trade.entryTs)
    last = Math.max(last, trade.exitTs ?? trade.entryTs)
  }
  // A position still open is still happening, wherever the bot stopped looking.
  const end = run.position || last === 0 ? now : last + candle
  if (!Number.isFinite(first)) return [end - QUIET_CANDLES * candle, end]
  const lead = Math.max(20 * candle, (end - first) * 0.04)
  return [first - lead, end]
}

/** The bot's own timeframe, or the first longer one the span fits in. */
export function recordTimeframe(
  span: [number, number],
  timeframe: string,
  offered: ReadonlyArray<string>,
): string {
  const length = span[1] - span[0]
  if (length / candleMs(timeframe) <= MOST_CANDLES) return timeframe
  const longer = offered
    .filter((tf) => candleMs(tf) > candleMs(timeframe))
    .sort((a, b) => candleMs(a) - candleMs(b))
  return (
    longer.find((tf) => length / candleMs(tf) <= MOST_CANDLES) ??
    longer.at(-1) ??
    timeframe
  )
}

function useRecordPrice(bot: BotDefinition, span: [number, number]) {
  const { fetchHistory, getTimeframes } = useMarketData()
  const { pluginsReady } = usePairlens()
  const timeframe = recordTimeframe(
    span,
    bot.timeframe,
    getTimeframes(bot.market),
  )
  const candle = candleMs(timeframe)
  // Whole candles, or every render would ask the exchange again.
  const from = Math.floor(span[0] / candle) * candle
  const to = Math.ceil(span[1] / candle) * candle
  return useQuery({
    queryKey: ['bot-record', bot.market, bot.pair, timeframe, from, to],
    enabled: pluginsReady,
    staleTime: 5 * 60_000,
    retry: 1,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const recent = to + 2 * candle >= Date.now()
      const bars = await fetchHistoryDepth(
        (limit, endTs) =>
          fetchHistory(
            bot.market,
            bot.pair,
            timeframe,
            limit,
            endTs ?? (recent ? undefined : to),
          ),
        Math.ceil((to - from) / candle) + 1,
      )
      const line = bars
        .filter((bar) => bar.ts >= from)
        .map((bar) => ({ ts: bar.ts, price: bar.close }))
      if (line.length < 2) throw new Error('No candles')
      return line
    },
  })
}

/** The ledger as the picture wants it, oldest first. */
export function pictureTrades(run: BotRunState, end: number) {
  return run.trades
    .map((trade): PictureTrade => {
      const open = trade.exitTs === null
      return {
        id: trade.id,
        from: trade.entryTs,
        to: trade.exitTs ?? end,
        entry: trade.entryPrice,
        exit: trade.exitPrice ?? run.lastPrice ?? trade.entryPrice,
        pnl: trade.pnl ?? (open ? run.unrealizedPnl : 0),
        kind: open ? 'open' : 'closed',
      }
    })
    .reverse()
}

export const BotRecord = memo(function BotRecord({
  bot,
  run,
  venueLabel,
  stopped,
  hot,
  onHot,
}: {
  bot: BotDefinition
  run: BotRunState
  venueLabel: string
  /** Where a guard ended it, and in which words. */
  stopped: { at: number; text: string } | null
  hot: string | null
  onHot: (id: string | null) => void
}) {
  const { t, i18n } = useTranslation()
  const [view, setView] = useState<View>('trades')
  // The clock counts in the bot's own candles: nothing here moves faster.
  const now = Math.ceil(Date.now() / 60_000) * 60_000
  const span = useMemo(
    () => recordSpan(run, bot.timeframe, now),
    [run, bot.timeframe, now],
  )
  const price = useRecordPrice(bot, span)
  const quote = quoteOf(bot.pair)
  const trades = useMemo(() => pictureTrades(run, span[1]), [run, span])
  const series = useMemo(() => buildBotSeries(run.trades), [run.trades])
  const days = useMemo(() => bucketBotDays(run.trades), [run.trades])
  const money = (value: number) =>
    quoteMoney(value, quote, { signed: true, whole: true })

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 pr-3.5 pb-2">
        <div
          role="group"
          aria-label={t('botsPage.page.show')}
          className="-ml-1.5 flex flex-wrap gap-0.5"
        >
          {VIEWS.map(([id, key]) => (
            <button
              key={id}
              type="button"
              aria-pressed={view === id}
              className={cn(PICK, view === id && PICK_ON)}
              onClick={() => setView(id)}
            >
              {t(key)}
            </button>
          ))}
        </div>
        <p className="text-[12.5px] text-muted-foreground tabular-nums">
          {run.lastPrice === null || run.lastBarTs === null
            ? t('botsPage.page.where', {
                pair: bot.pair,
                venue: venueLabel,
                timeframe: bot.timeframe,
              })
            : t('botsPage.page.whereNow', {
                pair: bot.pair,
                venue: venueLabel,
                timeframe: bot.timeframe,
                price: formatTokenPrice(run.lastPrice),
                time: shortMoment(run.lastBarTs, i18n.language),
              })}
        </p>
      </div>

      {view === 'trades' ? (
        <TradePicture
          label={t('botsPage.page.pictureLabel', { pair: bot.pair })}
          line={price.data ?? []}
          span={span}
          trades={trades}
          halt={stopped && stopped.at >= span[0] ? stopped : null}
          note={
            price.isError
              ? t('botsPage.page.noPrice', {
                  pair: bot.pair,
                  venue: venueLabel,
                })
              : trades.length === 0 && price.data
                ? t('botsPage.page.noTrades')
                : null
          }
          hot={hot}
          onHot={onHot}
          money={money}
        />
      ) : view === 'days' ? (
        <TradesPerDay
          label={t('botsPage.chartTradesTitle')}
          days={days}
          empty={t('botsPage.chartTradesEmpty')}
          money={money}
        />
      ) : (
        <TotalLine
          key={view}
          label={t(
            view === 'pnl'
              ? 'botsPage.chartPnlTitle'
              : 'botsPage.chartVolumeTitle',
          )}
          points={series.map((point) => ({
            ts: point.ts,
            value: view === 'pnl' ? point.pnl : point.volume,
          }))}
          span={span}
          signed={view === 'pnl'}
          empty={t(
            view === 'pnl'
              ? 'botsPage.chartPnlEmpty'
              : 'botsPage.chartVolumeEmpty',
          )}
          money={(value) =>
            quoteMoney(value, quote, { signed: view === 'pnl' })
          }
        />
      )}
    </>
  )
})
