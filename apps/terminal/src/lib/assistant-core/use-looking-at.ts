// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the assistant's window says it is looking at: "BTC-USDT on OKX, 15m"
 * over a chart, "Discovery, Spot" on a page. One translated phrase, so the
 * line can animate word by word without knowing what the words mean.
 */
import { useLocation } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import {
  isTokenAddress,
  normalizeInstrumentClass,
  parseMarketRefPath,
} from '@pairlens/shared/market-ref'

import type { TerminalPageId } from '@/lib/routing/pages'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { assetClassVisual } from '@/lib/asset-class/visuals'
import { tokenTicker } from '@/lib/dex/token-label'
import { pageForPath } from '@/lib/routing/pages'
import { useLookingAtStore } from '@/stores/looking-at-store'
import {
  isPredictionEventEntry,
  usePredictionPin,
} from '@/stores/prediction-directory-store'
import { useDisplayTokenByAddress } from '@/stores/token-directory-store'

/** The rail's own names, so the line and the rail never disagree. */
const PAGE_NAMES: Record<Exclude<TerminalPageId, 'discovery'>, string> = {
  accounts: 'nav.accounts',
  bots: 'nav.bots',
  research: 'nav.research',
  indicators: 'nav.indicators',
  workflows: 'nav.workflows',
  notifications: 'nav.notifications',
  plugins: 'nav.plugins',
  workspaceStore: 'nav.workspaceStore',
}

/** What a person would call an instrument, wherever it came from. */
export function useInstrumentName(
  pair: string,
  market: string,
): {
  name: string
  /** The one asset it is about, or null for a question with outcomes. */
  symbol: string | null
} {
  const pinned = usePredictionPin(pair)
  const base = pair.split('-')[0] ?? ''
  const isToken = isTokenAddress(base)
  const token = useDisplayTokenByAddress(isToken ? base : undefined, market)
  if (pinned)
    return {
      name: isPredictionEventEntry(pinned)
        ? pinned.title
        : (pinned.eventTitle ?? pinned.name),
      symbol: null,
    }
  if (isToken) {
    const { label } = tokenTicker(base, token)
    return { name: label, symbol: label }
  }
  return { name: pair, symbol: base }
}

/** The instrument on screen, or null on a page that has none. */
export function useInstrumentInView(): {
  name: string
  symbol: string | null
  market: string
  timeframe: string | null
} | null {
  const { pathname } = useLocation()
  const chart = useLookingAtStore((state) => state.charts.at(-1)?.chart ?? null)

  // A page wins over a chart that happens to be drawn on it (a preview in the
  // workbench): the page is what the person would say they are on.
  const page = pageForPath(pathname)
  const ref = page ? null : parseMarketRefPath(pathname)
  const pair = page ? '' : (chart?.pair ?? ref?.id ?? '')
  const market = page ? '' : (chart?.market ?? ref?.market ?? '')
  const named = useInstrumentName(pair, market)
  if (!pair) return null
  return { ...named, market, timeframe: chart?.timeframe ?? null }
}

export function useLookingAt(): string {
  const { t } = useTranslation()
  const { pathname, search } = useLocation()
  const { markets } = useAvailableMarkets()
  const instrument = useInstrumentInView()
  const page = pageForPath(pathname)

  if (page === 'discovery') {
    const section = normalizeInstrumentClass(
      String((search as Record<string, unknown>)['section'] ?? 'spot'),
    )
    return t('assistantDock.sees.discovery', {
      section: t(assetClassVisual(section ?? 'spot').labelKey),
    })
  }
  if (page) return t(PAGE_NAMES[page])
  if (!instrument) return t('assistantDock.sees.terminal')

  const { name, market, timeframe } = instrument
  const venue = markets.find((m) => m.value === market)?.label ?? market
  return timeframe
    ? t('assistantDock.sees.chart', { name, venue, timeframe })
    : t('assistantDock.sees.instrument', { name, venue })
}
