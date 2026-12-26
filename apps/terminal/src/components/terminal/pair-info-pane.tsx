// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useMemo } from 'react'
import { Info } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useQuery } from '@tanstack/react-query'

import { usePanePair } from '@pairlens/plugin-sdk'
import { cn } from '@pairlens/ui/lib/utils'
import { BottomPanelPlaceholder } from './bottom-panel-placeholder'
import type { TickerOverview } from '@pairlens/shared/instrument-types'

import type { LegacyAssetClassMap } from '@/lib/market-ref/legacy'
import { Shimmer, SkeletonStatus } from '@/components/panes/pane-skeletons'

import { PanePairPicker } from '@/components/layout/pane-pair-picker'
import { usePersistedState } from '@/hooks/use-persisted-state'
import { api } from '@/lib/api'
import { hasAppServer } from '@/lib/auth-client'
import {
  formatCompactCount,
  formatSectorLabel,
} from '@/lib/equities/company-format'
import { formatCompactUsd } from '@/lib/format-price'
import { useSymbolLogo } from '@/hooks/use-symbol-logo'
import { logoPlate } from '@/components/pair-picker/pair-avatar'
import { legacySymbolToInstrumentRef } from '@/lib/market-ref/legacy'
import { tickerOverviewTarget } from '@/lib/ticker-overview'

export function PairInfoPane() {
  const activePair = usePanePair()

  if (!activePair) {
    return <PanePairPicker />
  }

  return <PairInfoPaneInner pairKey={activePair.pairKey} />
}

function PairInfoPaneInner({ pairKey }: { pairKey: string }) {
  const { t } = useTranslation()

  // The same class rule the rest of the app navigates by: the side table a
  // picker wrote first, then the symbol's own shape. Reading the table ALONE
  // is what emptied this pane, because a pair reached by a shared link, by the
  // recents strip or by a venue switch never passed through a picker — so
  // MNT-USDT, a crypto pair by any reading, was refused as an unsupported
  // class rather than looked up.
  const [assetClassMap] = usePersistedState<LegacyAssetClassMap>(
    'pair-picker.assetClassMap',
    {},
  )
  const target = useMemo(
    () =>
      tickerOverviewTarget(legacySymbolToInstrumentRef(pairKey, assetClassMap)),
    [pairKey, assetClassMap],
  )

  // `api`, not the plugin transport: `usePluginFetch` builds its base from the
  // OWNING plugin's config, and only the two backend-bound official plugins
  // are handed one. This pane belongs to `pairlens-core`, so every request it
  // made went to the terminal's own origin — a 404 in dev, the SPA shell in
  // the hosted build, and an empty pane in both.
  const { data, isLoading, error } = useQuery({
    queryKey: ['ticker-overview', target?.assetClass, target?.ticker],
    queryFn: () => api.getTickerOverview(target!.ticker, target!.assetClass),
    enabled: hasAppServer && target !== null,
    staleTime: 30 * 60_000,
    gcTime: 60 * 60_000,
  })

  const overview = data?.overview ?? null

  if (!target) {
    return (
      <BottomPanelPlaceholder
        icon={Info}
        title={t('panes.pairInfo')}
        description={t('pairInfo.unsupported')}
      />
    )
  }

  if (!hasAppServer) {
    return (
      <BottomPanelPlaceholder
        icon={Info}
        title={t('panes.pairInfo')}
        description={t('pairInfo.standalone')}
      />
    )
  }

  if (isLoading) {
    return (
      <div className="space-y-3 py-1">
        <SkeletonStatus label={t('common.loading')} />
        <div className="flex items-center gap-2.5">
          <Shimmer className="size-9 rounded-full" />
          <Shimmer className="h-6 w-40" />
        </div>
        <Shimmer className="h-16 w-full" />
        <Shimmer className="h-24 w-full" />
      </div>
    )
  }

  if (error || !overview) {
    return (
      <BottomPanelPlaceholder
        icon={Info}
        title={t('panes.pairInfo')}
        description={error ? t('pairInfo.loadError') : t('pairInfo.noData')}
      />
    )
  }

  return <PairProfile assetClass={target.assetClass} overview={overview} />
}

/**
 * Who it is, the figures, then the words. In a wide panel the figures stand
 * beside the words instead of between them.
 */
function PairProfile({
  overview,
  assetClass,
}: {
  overview: TickerOverview
  assetClass: 'crypto' | 'stocks'
}) {
  const { t, i18n } = useTranslation()
  const logoUrl = useSymbolLogo(overview.ticker, assetClass)
  const day = (date: string) => longDay(date, i18n.language)

  const facts: Array<[label: string, value: string | null]> = [
    [
      t('pairInfo.marketCap'),
      overview.marketCap === null ? null : formatCompactUsd(overview.marketCap),
    ],
    [t('pairInfo.exchange'), overview.primaryExchange],
    [t('pairInfo.industry'), formatSectorLabel(overview.sicDescription)],
    [
      t('pairInfo.employees'),
      overview.totalEmployees?.toLocaleString(i18n.language) ?? null,
    ],
    [t('pairInfo.listed'), overview.listDate && day(overview.listDate)],
    [
      t('pairInfo.launched'),
      overview.dateLaunched && day(overview.dateLaunched),
    ],
    [
      t('pairInfo.sharesOutstanding'),
      formatCompactCount(overview.sharesOutstanding),
    ],
    [t('pairInfo.currency'), overview.currencyName.toUpperCase() || null],
  ]
  const links: Array<[label: string, href: string | null | undefined]> = [
    [hostOf(overview.homepageUrl) ?? '', overview.homepageUrl],
    [t('pairInfo.twitter'), overview.urls?.twitter[0]],
    [t('pairInfo.reddit'), overview.urls?.reddit[0]],
    [t('pairInfo.source'), overview.urls?.sourceCode[0]],
    [t('pairInfo.explorer'), overview.urls?.explorer[0]],
  ]
  const tags = overview.tags?.slice(0, 12) ?? []

  return (
    <div className="grid h-full auto-rows-min gap-x-8 gap-y-3 overflow-y-auto @min-[42rem]/pane:grid-cols-[minmax(0,1fr)_17rem]">
      <header className="flex min-w-0 items-center gap-2.5">
        {logoUrl && (
          <img
            alt=""
            className={cn(
              'size-9 shrink-0 rounded-full',
              logoPlate(assetClass),
            )}
            src={logoUrl}
          />
        )}
        <div className="min-w-0">
          <h3 className="truncate font-display text-[21px] leading-tight font-semibold tracking-[-0.035em]">
            {overview.name}
          </h3>
          <p className="truncate text-[12.5px] text-muted-foreground">
            {overview.ticker}
            {' · '}
            {overview.active ? (
              t('pairInfo.active')
            ) : (
              <b className="font-semibold text-foreground">
                {t('pairInfo.delisted')}
              </b>
            )}
          </p>
        </div>
      </header>

      <dl className="@min-[42rem]/pane:col-start-2 @min-[42rem]/pane:row-span-2 @min-[42rem]/pane:row-start-1">
        {facts.map(
          ([label, value]) =>
            value && (
              <div
                className="flex min-h-7 items-baseline justify-between gap-4 text-[13px]"
                key={label}
              >
                <dt className="shrink-0 text-muted-foreground">{label}</dt>
                <dd className="min-w-0 text-right text-[13px] font-medium tabular-nums">
                  {value}
                </dd>
              </div>
            ),
        )}
      </dl>

      <div className="min-w-0 space-y-3">
        {overview.description && (
          <p className="text-[13px] leading-relaxed text-pretty">
            {overview.description}
          </p>
        )}
        <ul className="flex flex-wrap gap-x-4 gap-y-1">
          {links.map(
            ([label, href]) =>
              label &&
              href && (
                <li key={label}>
                  <a
                    className="text-[13px] font-semibold underline-offset-4 hover:underline"
                    href={href}
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    {label}
                  </a>
                </li>
              ),
          )}
        </ul>
        {tags.length > 0 && (
          <ul className="flex flex-wrap gap-1">
            {tags.map((tag) => (
              <li
                className="rounded-md bg-well px-1.5 py-0.5 text-[11.5px] text-muted-foreground"
                key={tag}
              >
                {tag}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

/** The site's name, or nothing when the address is not one. */
function hostOf(url: string | null): string | null {
  if (!url || !URL.canParse(url)) return null
  return new URL(url).hostname.replace(/^www\./, '')
}

/** A calendar day, so read in UTC: it must not move with the reader's clock. */
function longDay(date: string, language: string): string {
  const ms = Date.parse(date)
  return Number.isNaN(ms)
    ? date
    : new Date(ms).toLocaleDateString(language, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      })
}
