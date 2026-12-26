// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Everything the phone's search finds that is not a market: the places of the
 * app, the venues, and what can be drawn on the chart.
 */
import { useMemo, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Bell,
  CalendarDays,
  ChartCandlestick,
  Compass,
  FileText,
  Gauge,
  Palette,
  Plug,
  Settings2,
  ShieldCheck,
  Smartphone,
  SquareFunction,
  Star,
  TrendingUp,
  Wallet,
} from 'lucide-react'
import { useInstallWay } from '../../install/install-prompt'
import type { LucideIcon } from 'lucide-react'
import type { MobileOverlay, MobileTab } from '../../mobile-focus-context'
import type { MarketOption } from '@/hooks/use-available-markets'
import { AssistantMark } from '@/components/assistant-dock/assistant-mark'
import { rankItems } from '@/components/omni-search/fuzzy'
import { buildMarketResults } from '@/components/omni-search/market-results'
import { venueClassVisual } from '@/components/omni-search/result-row'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import {
  INDICATOR_CATALOG,
  buildCustomCatalogEntries,
  entryLabel,
  getCustomIndicatorsVersion,
  subscribeToCustomIndicators,
} from '@/lib/indicators/indicator-catalog'

export type Place = {
  id: string
  icon: LucideIcon | 'assistant'
  fill: string
  /** Settings has no colour of its own. */
  quiet?: boolean
  labelKey: string
  hintKey: string
  keywords: Array<string>
  to: { overlay: MobileOverlay } | { tab: MobileTab }
}

/** The first eight stand under the search before you type. */
export const PLACES: Array<Place> = [
  {
    id: 'accounts',
    icon: Wallet,
    fill: 'var(--section-accounts)',
    labelKey: 'nav.accounts',
    hintKey: 'search.pages.accounts',
    keywords: ['exchange', 'wallet', 'broker', 'keys', 'balance'],
    to: { overlay: { kind: 'settings', section: 'accounts' } },
  },
  {
    id: 'notifications',
    icon: Bell,
    fill: 'var(--section-notifications)',
    labelKey: 'settings.nav.notifications',
    hintKey: 'search.pages.notifications',
    keywords: ['alerts', 'telegram', 'sound'],
    to: { overlay: { kind: 'settings', section: 'notifications' } },
  },
  {
    id: 'news',
    icon: FileText,
    fill: 'var(--cream)',
    labelKey: 'news.title',
    hintKey: 'mobile.search.hints.news',
    keywords: ['headlines', 'stories', 'sentiment'],
    to: { overlay: { kind: 'news', index: 0 } },
  },
  {
    id: 'events',
    icon: CalendarDays,
    fill: 'var(--asset-prediction)',
    labelKey: 'panes.events',
    hintKey: 'mobile.search.hints.events',
    keywords: ['predictions', 'polymarket', 'kalshi', 'odds'],
    to: { overlay: { kind: 'events' } },
  },
  {
    id: 'fear-greed',
    icon: Gauge,
    fill: 'var(--field-gold)',
    labelKey: 'fearGreed.title',
    hintKey: 'mobile.search.hints.fearGreed',
    keywords: ['sentiment', 'index', 'mood'],
    to: { overlay: { kind: 'fearGreed' } },
  },
  {
    id: 'risk',
    icon: ShieldCheck,
    fill: 'var(--section-plugins)',
    labelKey: 'settings.risk.riskLimits',
    hintKey: 'mobile.search.hints.risk',
    keywords: ['drawdown', 'loss', 'guardrails'],
    to: { overlay: { kind: 'settings', section: 'risk' } },
  },
  {
    id: 'appearance',
    icon: Palette,
    fill: 'var(--field-magenta)',
    labelKey: 'settings.nav.appearance',
    hintKey: 'mobile.search.hints.appearance',
    keywords: ['theme', 'color', 'dark', 'light'],
    to: { overlay: { kind: 'settings', section: 'appearance' } },
  },
  {
    id: 'settings',
    icon: Settings2,
    fill: 'var(--key)',
    quiet: true,
    labelKey: 'settings.title',
    hintKey: 'mobile.search.hints.settings',
    keywords: ['preferences', 'profile', 'language', 'currency', 'security'],
    to: { overlay: { kind: 'settings' } },
  },
  {
    id: 'pnl',
    icon: TrendingUp,
    fill: 'var(--section-accounts)',
    labelKey: 'mobile.panels.pnlToday',
    hintKey: 'mobile.search.hints.pnl',
    keywords: ['profit', 'loss', 'positions', 'trades'],
    to: { overlay: { kind: 'pnl' } },
  },
  {
    id: 'markets',
    icon: ChartCandlestick,
    fill: 'var(--field-gold)',
    labelKey: 'mobile.panels.allMarkets',
    hintKey: 'search.pages.discovery',
    keywords: ['markets', 'list', 'movers'],
    to: { overlay: { kind: 'markets' } },
  },
  {
    id: 'connect',
    icon: Plug,
    fill: 'var(--section-accounts)',
    labelKey: 'accounts.connectAccountTitle',
    hintKey: 'mobile.search.hints.connect',
    keywords: ['api key', 'exchange', 'wallet', 'broker'],
    to: { overlay: { kind: 'connect' } },
  },
  {
    id: 'install',
    icon: Smartphone,
    fill: 'var(--field-cyan)',
    labelKey: 'mobile.install.offerTitle',
    hintKey: 'mobile.install.offerBody',
    keywords: ['install', 'home screen', 'app', 'icon', 'pwa'],
    to: { overlay: { kind: 'install', from: 'search' } },
  },
  {
    id: 'discover',
    icon: Compass,
    fill: 'var(--section-pairs)',
    labelKey: 'mobile.shell.tabs.discover',
    hintKey: 'search.pages.discovery',
    keywords: ['home', 'movers'],
    to: { tab: 'discover' },
  },
  {
    id: 'watchlist',
    icon: Star,
    fill: 'var(--field-gold)',
    labelKey: 'mobile.shell.tabs.watchlist',
    hintKey: 'mobile.search.hints.watchlist',
    keywords: ['favorites', 'stars'],
    to: { tab: 'watchlist' },
  },
  {
    id: 'assistant',
    icon: 'assistant',
    fill: 'var(--field-iris)',
    labelKey: 'mobile.shell.tabs.copilot',
    hintKey: 'mobile.search.hints.assistant',
    keywords: ['ai', 'chat', 'ask'],
    to: { tab: 'copilot' },
  },
]

const GRID = 8
export const GRID_PLACES = PLACES.slice(0, GRID)

export type SearchThing = {
  id: string
  label: string
  hint: string
  fill: string
  quiet?: boolean
  face: { icon: Place['icon'] } | { venue: MarketOption }
  does:
    | { place: Place }
    | { venue: MarketOption }
    /** An indicator's type, as the catalog spells it. */
    | { indicator: string }
}

const MOST = 4

/**
 * The few that match, best first. `named` says the first of them IS what was
 * typed, so it goes above the markets that merely contain those letters.
 */
export function useSearchThings(
  query: string,
  here: string,
): { things: Array<SearchThing>; named: boolean } {
  const { t } = useTranslation()
  const { markets } = useAvailableMarkets()
  const installable = useInstallWay() !== null
  const custom = useSyncExternalStore(
    subscribeToCustomIndicators,
    getCustomIndicatorsVersion,
    getCustomIndicatorsVersion,
  )

  const drawn = useMemo(
    () =>
      [...buildCustomCatalogEntries(), ...INDICATOR_CATALOG].map((entry) => ({
        type: entry.type,
        label: entryLabel(entry, t),
        // `BollingerBands` is found by "bollinger bands" too.
        spelled: entry.type.replace(/([a-z])([A-Z])/g, '$1 $2'),
      })),
    // The catalog is read from a registry that says when it changed.
    [custom, t],
  )

  return useMemo(() => {
    const q = query.trim()
    if (q.length < 2) return { things: [], named: false }
    const venues = buildMarketResults(q, markets, here)
    const scored: Array<{ thing: SearchThing; score: number }> = []

    const places = installable
      ? PLACES
      : PLACES.filter((place) => place.id !== 'install')
    for (const { item, score } of rankItems(q, places, {
      primary: (place) => t(place.labelKey),
      keywords: (place) => place.keywords,
    })) {
      scored.push({
        score,
        thing: {
          id: `place:${item.id}`,
          label: t(item.labelKey),
          hint: t(item.hintKey),
          fill: item.fill,
          quiet: item.quiet,
          face: { icon: item.icon },
          does: { place: item },
        },
      })
    }
    venues.items.forEach((venue, i) => {
      const option = markets.find((m) => m.value === venue.marketId)
      if (!option) return
      const cls = option.assetClasses.at(0)
      scored.push({
        score: venues.topScore - i * 0.01,
        thing: {
          id: `venue:${option.value}`,
          label: option.label,
          hint: cls ? t(venueClassVisual(cls).nameKey) : '',
          fill: 'var(--cream)',
          face: { venue: option },
          does: { venue: option },
        },
      })
    })
    for (const { item, score } of rankItems(q, drawn, {
      primary: (entry) => entry.label,
      keywords: (entry) => [entry.spelled],
    })) {
      scored.push({
        score,
        thing: {
          id: `indicator:${item.type}`,
          label: item.label,
          hint: t('search.kind.indicator'),
          fill: 'var(--section-indicators)',
          face: { icon: SquareFunction },
          does: { indicator: item.type },
        },
      })
    }

    // Two letters are in every second word: only a name that starts with them.
    const things = scored
      .filter(
        ({ thing }) =>
          q.length > 2 || thing.label.toLowerCase().startsWith(q.toLowerCase()),
      )
      .sort((a, b) => b.score - a.score)
      .slice(0, MOST)
      .map(({ thing }) => thing)
    const first = things.at(0)
    if (venues.namesVenue) {
      const named = things.findIndex((x) => 'venue' in x.does)
      if (named > 0) things.unshift(...things.splice(named, 1))
    }
    return {
      things,
      named:
        venues.namesVenue ||
        (q.length >= 3 &&
          Boolean(first?.label.toLowerCase().startsWith(q.toLowerCase()))),
    }
  }, [query, markets, here, drawn, installable, t])
}

/** The picture of a place, a venue or an indicator, on its own colour. */
export function ThingFace({
  fill,
  quiet,
  face,
  size,
}: Pick<SearchThing, 'fill' | 'quiet' | 'face'> & { size: number }) {
  const box = { width: size, height: size, borderRadius: size * 0.3 }
  if ('venue' in face) {
    return face.venue.iconUrl ? (
      <img
        alt=""
        className="shrink-0 object-cover"
        src={face.venue.iconUrl}
        style={box}
      />
    ) : (
      <span
        className="flex shrink-0 items-center justify-center bg-key font-display font-semibold text-foreground"
        style={{ ...box, fontSize: size * 0.42 }}
      >
        {face.venue.label.slice(0, 1)}
      </span>
    )
  }
  const Icon = face.icon
  return (
    <span
      className={
        quiet
          ? 'flex shrink-0 items-center justify-center text-foreground'
          : 'flex shrink-0 items-center justify-center text-ink'
      }
      style={{ ...box, background: fill }}
    >
      {Icon === 'assistant' ? (
        <AssistantMark size={size * 0.56} />
      ) : (
        <Icon size={size * 0.48} strokeWidth={2.1} />
      )}
    </span>
  )
}
