// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What a script is run on: the exchange, the pair, the candle, how many. */
import { useTranslation } from 'react-i18next'

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@pairlens/ui/components/ui/select'

import type { Timeframe } from '@pairlens/fast-financial-charts/types'
import type { RunTarget } from './use-script-run'
import { PairAvatar } from '@/components/pair-picker/pair-avatar'
import { PairWord } from '@/components/pair-picker/pair-word'
import { MarketPicker } from '@/components/terminal/market-picker'
import { useAvailableMarkets } from '@/hooks/use-available-markets'

/**
 * How much history a run pulls. A long moving average needs real depth before
 * its output means anything, and a backtest over 300 bars says almost nothing,
 * but every extra bar is Python work each time a number moves. So it is the
 * user's call.
 */
const BAR_COUNTS = [300, 500, 1000, 2000] as const
export const DEFAULT_BAR_COUNT = 500

const PICK =
  'w-auto gap-1.5 rounded-chip border-0 bg-well px-[11px] text-[13px] font-medium shadow-none hover:bg-raised data-[size=default]:h-8 dark:bg-well dark:hover:bg-raised'

export function TargetChips({
  target,
  timeframes,
  onChange,
}: {
  target: RunTarget
  timeframes: ReadonlyArray<Timeframe>
  onChange: (patch: Partial<RunTarget>) => void
}) {
  const { t } = useTranslation()
  const { markets } = useAvailableMarkets()
  const venue =
    markets.find((option) => option.value === target.market)?.label ??
    target.market.toUpperCase()
  const depths = BAR_COUNTS.map((count) => ({
    value: String(count),
    label: t('indicatorsPage.barCount', { count }),
  }))
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <MarketPicker
        market={target.market}
        marketOptions={markets}
        onMarketChange={(market) => market && onChange({ market })}
        className="bg-well"
        aria-label={t('indicatorsPage.market')}
      />
      <PairWord
        market={target.market}
        venue={venue}
        pair={target.pair}
        chip={
          <>
            <PairAvatar
              base={target.pair.split('-')[0]}
              size="sm"
              className="size-[18px] text-[8px]"
            />
            {target.pair}
          </>
        }
        onChange={(pair) => onChange({ pair })}
      />
      <Select
        items={timeframes.map((tf) => ({ value: tf, label: tf }))}
        value={target.timeframe}
        onValueChange={(timeframe) => timeframe && onChange({ timeframe })}
      >
        <SelectTrigger
          className={PICK}
          aria-label={t('indicatorsPage.timeframe')}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {timeframes.map((tf) => (
            <SelectItem key={tf} value={tf}>
              {tf}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select
        items={depths}
        value={String(target.bars)}
        onValueChange={(bars) => bars && onChange({ bars: Number(bars) })}
      >
        <SelectTrigger
          className={PICK}
          aria-label={t('indicatorsPage.barDepth')}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {depths.map((depth) => (
            <SelectItem key={depth.value} value={depth.value}>
              {depth.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
