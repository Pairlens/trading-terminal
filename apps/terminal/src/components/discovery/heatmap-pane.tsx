// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from '@tanstack/react-router'
import { ChartCandlestick, Grid3X3 } from 'lucide-react'

import { cn } from '@pairlens/ui'
import { Button } from '@pairlens/ui/components/ui/button'
import {
  usePluginFetch,
  usePluginHost,
  usePluginQuery,
} from '@pairlens/plugin-sdk'
import type {
  HeatmapItem,
  HeatmapResponse,
} from '@pairlens/shared/instrument-types'

import { PaneHeaderMetric } from '@/components/layout/pane-header-slot'
import { Caption, Figure } from '@/components/panes/figures'
import { PaneEmpty } from '@/components/panes/pane-primitives'
import { Shimmer, SkeletonStatus } from '@/components/panes/pane-skeletons'
import { TreemapGrid } from '@/components/panes/treemap-grid'
import { PairAvatar } from '@/components/pair-picker/pair-avatar'
import { MiniPriceChart } from '@/components/discovery/mini-price-chart'
import { COIN_MOVE_FULL_PCT, coinHeat, coinTileFit } from '@/lib/coin-tiles'
import { formatCompactUsd, formatPrice } from '@/lib/format-price'
import { formatMove, moveClass, moveTone } from '@/lib/format-move'
import { formatRelativeTime } from '@/lib/format-time'
import { fetchHeatmapWithFallback } from '@/lib/public-market-data'
import { usePreferredMarketResolver } from '@/hooks/use-preferred-market'
import { useRoom } from '@/hooks/use-room'
import { chartLinkProps } from '@/lib/market-ref/link'

// ---------------------------------------------------------------------------
// The whole market in one picture: a coin is as big as its market cap, and its
// colour says which way the day went and how hard.
//
// What the pointer is on is read below the map, in one line, or large with its
// chart when the panel is tall enough to be the main thing on the board.
// Pressing a coin keeps it there. In a panel with no room for either, a press
// opens the chart straight away.
// ---------------------------------------------------------------------------

/** The fill for a day's move. Both sides start from the same neutral step. */
function moveTint(change: number): string {
  const side = change >= 0 ? 'var(--up-fill)' : 'var(--down-fill)'
  return `color-mix(in oklab, ${side} ${coinHeat(change).toFixed(0)}%, var(--raised))`
}

function paintCoin(coin: HeatmapItem) {
  return {
    background: moveTint(coin.percentChange24h),
    // From here on the fill is more money colour than neutral, and takes the
    // ink that was chosen to read on it.
    ...(coinHeat(coin.percentChange24h) > 66
      ? { color: 'var(--money-ink)' }
      : {}),
  }
}

const sizeOfCoin = (coin: HeatmapItem) => coin.marketCap
/** Two coins of the first hundred can share a ticker. */
const keyOfCoin = (coin: HeatmapItem) => `${coin.symbol}:${coin.name}`

/** Resolve relative URLs (e.g. `/api/symbol-logo/btc`) against the App Server base */
function resolveLogoUrl(
  url: string | null,
  appServerUrl: string,
): string | null {
  if (!url) return null
  if (url.startsWith('/')) return `${appServerUrl}${url}`
  return url
}

function CoinLogo({ coin, size }: { coin: HeatmapItem; size: number }) {
  return (
    <span
      className="flex shrink-0"
      style={{ width: size, height: size, fontSize: Math.max(8, size * 0.32) }}
    >
      <PairAvatar
        base={coin.symbol}
        className="size-full [font-size:inherit]"
        logoUrl={coin.logoUrl}
      />
    </span>
  )
}

/** One coin's words, at the size its tile allows. */
function CoinTile({
  coin,
  box,
  on,
}: {
  coin: HeatmapItem
  box: { width: number; height: number }
  on: boolean
}) {
  const fit = coinTileFit(coin.symbol, box.width, box.height)
  return (
    <>
      <span
        className={cn(
          'absolute inset-0 flex flex-col',
          fit.symbol > 0 ? 'items-start' : 'items-center justify-center',
        )}
        style={{ padding: fit.padding }}
      >
        {fit.logo > 0 ? <CoinLogo coin={coin} size={fit.logo} /> : null}
        {fit.symbol > 0 ? (
          <span
            className={cn(
              'max-w-full shrink-0 truncate pb-[0.06em] font-display leading-[0.95] font-semibold tracking-[-0.055em]',
              fit.logo > 0 && 'mt-[0.18em]',
            )}
            style={{ fontSize: fit.symbol }}
          >
            {coin.symbol}
          </span>
        ) : null}
        {fit.move > 0 ? (
          <span
            className="mt-auto font-display leading-none font-semibold tracking-[-0.045em] tabular-nums"
            style={{ fontSize: fit.move }}
          >
            {formatMove(coin.percentChange24h, 1)}
          </span>
        ) : null}
      </span>
      {on ? (
        <span
          className="absolute inset-0 border-[3px] border-foreground"
          style={{
            borderRadius: Math.min(12, Math.min(box.width, box.height) / 4),
          }}
        />
      ) : null}
    </>
  )
}

/** What the colours mean, from a hard fall to a hard rise. */
function MoveScale() {
  return (
    <span
      aria-hidden
      className="flex shrink-0 items-center gap-2 font-mono text-[11.5px] text-muted-foreground"
    >
      -{COIN_MOVE_FULL_PCT}%
      <span className="flex gap-0.5">
        {[-10, -5, -1.5, 0, 1.5, 5, 10].map((change) => (
          <i
            className="h-2.5 w-[18px] rounded-[3px]"
            key={change}
            style={{ background: moveTint(change) }}
          />
        ))}
      </span>
      +{COIN_MOVE_FULL_PCT}%
    </span>
  )
}

type ReadoutProps = {
  coin: HeatmapItem
  market: string
}

const chartOf = (coin: HeatmapItem, market: string) =>
  chartLinkProps({ cls: 'spot', market, id: `${coin.symbol}-USDT` })

function OpenChart({ coin, market, big }: ReadoutProps & { big?: boolean }) {
  const { t } = useTranslation()
  return (
    <Button
      className={cn(
        'shrink-0',
        big &&
          'h-12 gap-2 rounded-board px-5 font-display text-[17px] font-semibold tracking-[-0.02em]',
      )}
      nativeButton={false}
      render={<Link {...chartOf(coin, market)} />}
      size={big ? 'lg' : 'sm'}
      variant={big ? 'solid' : 'secondary'}
    >
      <ChartCandlestick />
      {t('heatmap.openChart')}
    </Button>
  )
}

/** One coin in one line, for a panel that is mostly map. */
function CoinLine({ coin, market }: ReadoutProps) {
  const { t } = useTranslation()
  return (
    <div className="mt-2.5 flex h-9 shrink-0 items-center gap-2.5">
      <CoinLogo coin={coin} size={28} />
      <span className="flex min-w-0 flex-1 items-baseline gap-2">
        <span className="truncate font-display text-[15px] font-semibold tracking-[-0.03em]">
          {coin.name}
        </span>
        <span className="font-mono text-[13px] font-medium tabular-nums">
          {formatPrice(coin.price)}
        </span>
        <span
          className={cn(
            'font-mono text-xs font-medium tabular-nums',
            moveClass(coin.percentChange24h),
          )}
        >
          {formatMove(coin.percentChange24h)}
        </span>
      </span>
      <Caption className="hidden shrink-0 items-baseline gap-1.5 @min-[460px]/pane:flex">
        {t('heatmap.marketCap')}
        <span className="font-mono text-xs font-medium text-foreground tabular-nums">
          {formatCompactUsd(coin.marketCap)}
        </span>
      </Caption>
      <Caption className="hidden shrink-0 items-baseline gap-1.5 @min-[600px]/pane:flex">
        {t('heatmap.volume24h')}
        <span className="font-mono text-xs font-medium text-foreground tabular-nums">
          {formatCompactUsd(coin.volume24h)}
        </span>
      </Caption>
      <OpenChart coin={coin} market={market} />
    </div>
  )
}

/** One coin at the size of a page, for a panel with the height to spare. */
function CoinPage({ coin, market }: ReadoutProps) {
  const { t } = useTranslation()
  const facts = [
    { label: t('heatmap.marketCap'), value: formatCompactUsd(coin.marketCap) },
    { label: t('heatmap.volume24h'), value: formatCompactUsd(coin.volume24h) },
  ]
  return (
    <div className="mt-4 grid h-[clamp(260px,30cqh,372px)] shrink-0 grid-cols-[minmax(0,5fr)_minmax(0,8fr)] gap-7 pt-3 pb-1">
      <div className="flex min-w-0 flex-col">
        <div className="flex items-center gap-3">
          <CoinLogo coin={coin} size={44} />
          <span className="min-w-0">
            <span className="block truncate font-display text-[26px] leading-none font-semibold tracking-[-0.045em]">
              {coin.name}
            </span>
            <Caption className="mt-1 block">{coin.symbol}</Caption>
          </span>
        </div>
        <p className="mt-6 -ml-[0.045em] truncate font-display text-[clamp(40px,7cqi,84px)] leading-[0.92] font-semibold tracking-[-0.05em]">
          {formatPrice(coin.price)}
        </p>
        <p className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <span className="flex items-baseline gap-1.5">
            <Figure
              className={cn('text-[17px]', moveClass(coin.percentChange24h))}
            >
              {formatMove(coin.percentChange24h)}
            </Figure>
            <Caption>{t('topCoins.col24h')}</Caption>
          </span>
          <span className="flex items-baseline gap-1.5">
            <Figure
              className={cn('text-[17px]', moveClass(coin.percentChange7d))}
            >
              {formatMove(coin.percentChange7d)}
            </Figure>
            <Caption>{t('heatmap.week')}</Caption>
          </span>
        </p>
        <dl className="mt-auto flex gap-7">
          {facts.map((fact) => (
            <div className="min-w-0" key={fact.label}>
              <dt>
                <Caption>{fact.label}</Caption>
              </dt>
              <dd className="mt-1">
                <Figure>{fact.value}</Figure>
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="relative min-w-0">
        <MiniPriceChart
          area
          className="h-full w-full"
          key={coin.symbol}
          market={market}
          pair={`${coin.symbol}-USDT`}
          tone={moveTone(coin.percentChange24h)}
        />
        <span className="absolute right-0 bottom-0">
          <OpenChart big coin={coin} market={market} />
        </span>
      </div>
    </div>
  )
}

/** The map's own shape while it loads: one big tile and the ones around it. */
function HeatmapSkeleton() {
  const { t } = useTranslation()
  return (
    <div className="grid min-h-0 flex-1 grid-cols-6 grid-rows-4 gap-1">
      <SkeletonStatus label={t('common.loading')} />
      <Shimmer className="col-span-3 row-span-4 h-full w-full rounded-board" />
      <Shimmer className="col-span-3 row-span-2 h-full w-full rounded-board" />
      {Array.from({ length: 6 }, (_, i) => (
        <Shimmer className="h-full w-full rounded-chip" key={i} />
      ))}
    </div>
  )
}

export function HeatmapPane() {
  const { t } = useTranslation()
  const host = usePluginHost()
  const appServerUrl = String(host.config['appServerUrl'] ?? '')
  const apiFetch = usePluginFetch()
  const navigate = useNavigate()

  const { data, isLoading, error } = usePluginQuery<HeatmapResponse>({
    queryKey: ['heatmap'],
    queryFn: async () => {
      const result = await fetchHeatmapWithFallback(apiFetch)
      result.items.forEach((item) => {
        item.logoUrl = resolveLogoUrl(item.logoUrl, appServerUrl) ?? null
      })
      return result
    },
    staleTime: 5 * 60_000,
    gcTime: 30 * 60_000,
  })

  const coins = useMemo(
    () =>
      (data?.items ?? [])
        .filter((item) => item.marketCap > 0)
        .sort((a, b) => b.marketCap - a.marketCap),
    [data],
  )
  const updatedAt = data?.updatedAt ?? null

  const [kept, setKept] = useState<string | null>(null)
  const [pointed, setPointed] = useState<HeatmapItem | null>(null)
  const [lineRef, hasLine] = useRoom({ width: 260, height: 240 })
  const [pageRef, hasPage] = useRoom({ width: 640, height: 680 })
  const measure = useCallback(
    (el: HTMLElement | null) => {
      lineRef(el)
      pageRef(el)
    },
    [lineRef, pageRef],
  )

  // Every tile is a USDT spot pair, so the venue is resolved once for the
  // map rather than guessed per tile.
  const market = usePreferredMarketResolver()('crypto-spot')
  const open = useCallback(
    (coin: HeatmapItem) => void navigate(chartOf(coin, market)),
    [navigate, market],
  )

  const shown =
    pointed ?? coins.find((coin) => keyOfCoin(coin) === kept) ?? coins[0]

  return (
    <div className="flex h-full min-h-0 flex-col" ref={measure}>
      {updatedAt && (
        <PaneHeaderMetric>
          {t('common.updated', { time: formatRelativeTime(updatedAt) })}
        </PaneHeaderMetric>
      )}
      {isLoading ? (
        <HeatmapSkeleton />
      ) : error || coins.length === 0 ? (
        <PaneEmpty
          icon={Grid3X3}
          title={error ? t('heatmap.failed') : t('heatmap.noData')}
          body={error ? t('heatmap.tryLater') : t('heatmap.willAppear')}
        />
      ) : (
        <>
          <div className="mb-2 hidden h-7 shrink-0 items-center gap-3 @min-[520px]/pane:flex">
            <Caption className="min-w-0 flex-1 truncate">
              {t('heatmap.legend')}
            </Caption>
            <MoveScale />
          </div>
          <TreemapGrid
            data={coins}
            describe={(coin) =>
              t('heatmap.tile', {
                name: coin.name,
                change: formatMove(coin.percentChange24h),
                cap: formatCompactUsd(coin.marketCap),
              })
            }
            keyOf={keyOfCoin}
            minArea={420}
            onActivate={open}
            onPoint={hasLine ? setPointed : undefined}
            onSelect={(coin) => {
              if (!hasLine) return open(coin)
              setKept(keyOfCoin(coin))
            }}
            paint={paintCoin}
            selected={hasLine ? keyOfCoin(shown) : null}
            sizeOf={sizeOfCoin}
          >
            {(coin, box, on) => <CoinTile box={box} coin={coin} on={on} />}
          </TreemapGrid>
          {hasPage ? (
            <CoinPage coin={shown} market={market} />
          ) : hasLine ? (
            <CoinLine coin={shown} market={market} />
          ) : null}
        </>
      )}
    </div>
  )
}
