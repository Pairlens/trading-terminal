// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Where a coin is going, small enough for a row.
 *
 * Quiet when it is going nowhere: a list of coins that are asleep should not
 * look like a list of coins that hold their price.
 */
import { memo, useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui/lib/utils'

import type { CoinTrend } from '@/lib/memecoins/coin-trend'
import { ChangeCell } from '@/components/memecoins/memecoin-pane-primitives'
import { trendPath } from '@/lib/memecoins/coin-trend'

const STROKE = {
  up: 'stroke-up',
  down: 'stroke-down',
  flat: 'stroke-quiet',
} as const

export const CoinTrendLine = memo(function CoinTrendLine({
  className,
  height,
  trend,
  width,
}: {
  className?: string
  height: number
  trend: CoinTrend
  width: number
}) {
  const { t } = useTranslation()
  const path = useMemo(
    () => trendPath(trend, width, height),
    [height, trend, width],
  )
  return (
    <span className={cn('block shrink-0', className)}>
      <svg
        aria-hidden
        className={cn('block fill-none', STROKE[trend.tone])}
        height={height}
        strokeLinejoin="round"
        strokeWidth="1.75"
        viewBox={`0 0 ${width} ${height}`}
        width={width}
      >
        <path d={path} />
      </svg>
      <span className="sr-only">
        {t('memecoins.stats.marketCap')},{' '}
        {trend.since === 'launch'
          ? t('memecoins.preview.sinceLaunch')
          : t(`memecoins.flow.${trend.since}`)}{' '}
        <ChangeCell percent={trend.percent} />
      </span>
    </span>
  )
})
