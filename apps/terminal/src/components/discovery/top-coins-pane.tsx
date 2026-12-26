// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'

import { Link } from '@tanstack/react-router'
import { useVirtualizer } from '@tanstack/react-virtual'
import { TrendingUp } from 'lucide-react'

import { cn } from '@pairlens/ui'
import {
  usePluginFetch,
  usePluginHost,
  usePluginQuery,
} from '@pairlens/plugin-sdk'
import type { TopCoinsResponse } from '@pairlens/shared/instrument-types'

import { PairAvatar } from '@/components/pair-picker/pair-avatar'
import { MiniPriceChart } from '@/components/discovery/mini-price-chart'
import { PaneHeaderMetric } from '@/components/layout/pane-header-slot'
import { PaneColumnHeader, PaneEmpty } from '@/components/panes/pane-primitives'
import { Shimmer, SkeletonStatus } from '@/components/panes/pane-skeletons'
import { usePreferredMarketResolver } from '@/hooks/use-preferred-market'
import { formatCompactUsd, formatPrice } from '@/lib/format-price'
import { formatMove, moveClass, moveTone } from '@/lib/format-move'
import { chartLinkProps } from '@/lib/market-ref/link'
import { formatRelativeTime } from '@/lib/format-time'
import { fetchTopCoinsWithFallback } from '@/lib/public-market-data'

/** One height for a row and its placeholder, and for the virtualizer. */
const ROW_HEIGHT = 44

/**
 * Column budget, measured rather than guessed: rank, coin, price and 24h need
 * 348px together with a short trend line, so that is where the trend appears.
 * A narrower rail would push the 24h number off the edge instead. The line
 * grows with the panel, and market cap waits for room of its own.
 */
const GRID =
  'grid grid-cols-[20px_minmax(0,1fr)_auto_64px] items-center gap-x-3 px-2 @min-[352px]/pane:grid-cols-[20px_minmax(0,1fr)_48px_84px_64px] @min-[560px]/pane:grid-cols-[24px_minmax(0,1.2fr)_minmax(64px,1fr)_104px_72px_84px]'

const TREND = 'hidden @min-[352px]/pane:block'
const MARKET_CAP = 'hidden @min-[560px]/pane:block'
const NUMBER = 'text-right font-mono text-xs font-medium tabular-nums'

/** Resolve relative URLs (e.g. `/api/symbol-logo/btc`) against the App Server base */
function resolveLogoUrl(
  url: string | null,
  appServerUrl: string,
): string | null {
  if (!url) return null
  if (url.startsWith('/')) return `${appServerUrl}${url}`
  return url
}

export function TopCoinsPane() {
  const { t } = useTranslation()
  const host = usePluginHost()
  const appServerUrl = String(host.config['appServerUrl'] ?? '')
  const apiFetch = usePluginFetch()
  // The ranking is exchange-agnostic (CMC/CoinGecko), but a candle isn't —
  // trend lines are drawn from whichever crypto venue this build can reach.
  const cryptoMarket = usePreferredMarketResolver()('crypto')

  const { data, isLoading, error } = usePluginQuery<TopCoinsResponse>({
    queryKey: ['top-coins'],
    queryFn: async () => {
      const result = await fetchTopCoinsWithFallback(apiFetch)
      result.coins.forEach((c) => {
        c.logoUrl = resolveLogoUrl(c.logoUrl, appServerUrl) ?? null
      })
      return result
    },
    staleTime: 5 * 60_000,
    gcTime: 30 * 60_000,
  })

  const coins = data?.coins ?? []
  const updatedAt = data?.updatedAt ?? null

  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const rowVirtualizer = useVirtualizer({
    count: coins.length,
    getScrollElement: () => scrollContainerRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 10,
  })

  return (
    <div className="flex h-full flex-col">
      {updatedAt && (
        <PaneHeaderMetric>
          {t('common.updated', { time: formatRelativeTime(updatedAt) })}
        </PaneHeaderMetric>
      )}

      {!isLoading && (error || coins.length === 0) ? (
        <PaneEmpty
          icon={TrendingUp}
          title={error ? t('topCoins.failed') : t('topCoins.noData')}
          body={error ? t('topCoins.tryLater') : t('topCoins.willAppear')}
        />
      ) : (
        <>
          <PaneColumnHeader className={cn(GRID, 'h-6 shrink-0')}>
            <span>#</span>
            <span>{t('topCoins.colCoin')}</span>
            <span className={TREND}>{t('common.trend')}</span>
            <span className="text-right">{t('topCoins.colPrice')}</span>
            <span className="text-right">{t('topCoins.col24h')}</span>
            <span className={cn(MARKET_CAP, 'text-right')}>
              {t('topCoins.colMktCap')}
            </span>
          </PaneColumnHeader>
          {isLoading ? (
            <div className="min-h-0 flex-1 overflow-hidden">
              <SkeletonStatus label={t('common.loading')} />
              {Array.from({ length: 12 }, (_, i) => (
                <div className={GRID} key={i} style={{ height: ROW_HEIGHT }}>
                  <Shimmer className="h-3 w-3" />
                  <span className="flex items-center gap-2.5">
                    <Shimmer className="size-7 rounded-full" />
                    <Shimmer className="h-3 w-16" />
                  </span>
                  <span className={TREND}>
                    <Shimmer className="h-4 w-full" />
                  </span>
                  <Shimmer className="ml-auto h-3 w-14" />
                  <Shimmer className="ml-auto h-3 w-11" />
                  <span className={MARKET_CAP}>
                    <Shimmer className="ml-auto h-3 w-12" />
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div ref={scrollContainerRef} className="flex-1 overflow-y-auto">
              <div
                className="relative"
                style={{ height: rowVirtualizer.getTotalSize() }}
              >
                {rowVirtualizer.getVirtualItems().map((row) => {
                  const coin = coins[row.index]
                  return (
                    <Link
                      key={row.key}
                      {...chartLinkProps({
                        cls: 'spot',
                        market: cryptoMarket,
                        id: `${coin.symbol}-USDT`,
                      })}
                      className={cn(
                        GRID,
                        'absolute inset-x-0 top-0 rounded-pick transition-colors hover:bg-well',
                      )}
                      style={{
                        height: row.size,
                        translate: `0 ${row.start}px`,
                      }}
                    >
                      <span className="font-mono text-xs text-muted-foreground tabular-nums">
                        {coin.rank}
                      </span>
                      <span className="flex min-w-0 items-center gap-2.5">
                        <PairAvatar
                          base={coin.symbol}
                          logoUrl={coin.logoUrl}
                          size="sm"
                        />
                        <span className="min-w-0">
                          <span className="block truncate font-display text-[13.5px] leading-tight font-semibold tracking-[-0.02em]">
                            {coin.symbol}
                          </span>
                          <span
                            className="block truncate text-xs leading-tight text-muted-foreground"
                            title={coin.name}
                          >
                            {coin.name}
                          </span>
                        </span>
                      </span>
                      <span className={TREND}>
                        <MiniPriceChart
                          market={cryptoMarket}
                          pair={`${coin.symbol}-USDT`}
                          className="h-5 w-full"
                          tone={moveTone(coin.percentChange24h)}
                        />
                      </span>
                      <span className={NUMBER}>{formatPrice(coin.price)}</span>
                      <span
                        className={cn(NUMBER, moveClass(coin.percentChange24h))}
                      >
                        {formatMove(coin.percentChange24h)}
                      </span>
                      <span
                        className={cn(
                          MARKET_CAP,
                          NUMBER,
                          'text-muted-foreground',
                        )}
                      >
                        {formatCompactUsd(coin.marketCap)}
                      </span>
                    </Link>
                  )
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
