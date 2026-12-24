// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What an alert would have done, in a number, a line and on the price. */
import { PERCENT_WINDOW_MS } from '@pairlens/notification-engine/simple-alerts'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'

import { AlertChart, AlertCount } from './alert-chart'
import type { AlertWords } from './use-alert-words'
import type { AlertDraft } from '@/lib/notifications/alert-draft'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { useLivePairPrice } from '@/hooks/use-live-pair-price'
import { spanText } from '@/lib/bots/quote-money'
import { awayFrom, isLevel, specOf } from '@/lib/notifications/alert-draft'
import { barMs, sampleMessage } from '@/lib/notifications/rehearsal'
import { simpleRule } from '@/lib/notifications/simple-rule'
import { percentText } from '@/lib/workflows/step-text'

/** The message as it last arrived, or as it would the first time. */
export function useMessage({ draft, replay, now }: AlertWords) {
  const last = replay.rings.at(-1)?.message
  return useMemo(
    () =>
      last ??
      sampleMessage(simpleRule(specOf(draft)).steps, {
        pair: draft.pair,
        market: draft.market,
        price: now || undefined,
      }),
    [last, draft, now],
  )
}

/** How often, and where on the price. */
export function AlertPicture({
  words,
  onKeep,
  className,
}: {
  words: AlertWords
  onKeep: (draft: AlertDraft | null) => void
  className?: string
}) {
  const { t, i18n } = useTranslation()
  const { markets } = useAvailableMarkets()
  const { draft, replay, now, setTrial } = words
  const { way, price, pair, market } = draft
  const { plan, rings, bars } = replay
  const venue = markets.find((one) => one.value === market)?.label ?? market
  const span = plan ? plan.bars * barMs(plan.timeframe) : 0
  return (
    <div className={cn('flex min-h-0 flex-col gap-4', className)}>
      <AlertCount
        state={replay.state}
        count={rings.length}
        title={t('notifications.write.times', {
          count: rings.length,
          span: spanText(span, i18n.language),
        })}
      >
        {isLevel(way) ? (
          <FromHere
            pair={pair}
            market={market}
            level={price}
            way={way}
            last={now}
          />
        ) : bars.length > 0 ? (
          t('notifications.write.blocks', {
            window: spanText(PERCENT_WINDOW_MS[draft.window], i18n.language),
          })
        ) : null}
      </AlertCount>
      <AlertChart
        replay={replay}
        venue={venue}
        pair={pair}
        level={
          isLevel(way)
            ? {
                price,
                way,
                onChange: (next, held) =>
                  (held ? setTrial : onKeep)({ ...draft, price: next }),
              }
            : null
        }
      />
    </div>
  )
}

function FromHere({
  pair,
  market,
  level,
  way,
  last,
}: {
  pair: string
  market: string
  level: number
  way: 'above' | 'below'
  /** The last candle's price, until the live one is here. */
  last: number
}) {
  const { t } = useTranslation()
  const { price } = useLivePairPrice(pair, market)
  const now = price ?? last
  if (!(now > 0) || !(level > 0)) return null
  const away = awayFrom(level, now, way) * (way === 'above' ? 1 : -1)
  const percent = percentText(Math.round(Math.abs(away) * 10) / 10, false)
  return Math.abs(away) < 0.05
    ? t('notifications.write.levelIsPrice')
    : away > 0
      ? t('notifications.write.levelAbove', { percent })
      : t('notifications.write.levelBelow', { percent })
}
