// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Find one instrument: a search field, the venue to read it from, the rows.
 *
 * The body of three pickers that used to be three copies: a panel with no
 * market yet, the symbol chip on a chart, a workspace's market variable. The
 * venue sat above the list as twenty-two chips in a scrolling box; it is one
 * choice, so it is one menu.
 */
import { useCallback, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, ChevronDown, Search } from 'lucide-react'

import { cn } from '@pairlens/ui'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@pairlens/ui/components/ui/dropdown-menu'

import type { KeyboardEvent } from 'react'
import type { PairEntry } from '@/components/pair-picker/pair-picker-data'
import { PairSearchResults } from '@/components/pair-picker/pair-search-results'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { usePersistedState } from '@/hooks/use-persisted-state'
import { entryToMarketRef } from '@/lib/market-ref/entry'
import { useWatchlistsStore } from '@/stores/watchlists-store'

export type PickedPair = { pairKey: string; market: string }

export function PairFinder({
  className,
  maxResults = 16,
  onPick,
  startMarket,
}: {
  /** The list takes the height that is left, so the caller sets one. */
  className?: string
  maxResults?: number
  onPick: (pair: PickedPair) => void
  /** The venue the menu opens on: the one in use, when there is one. */
  startMarket?: string
}) {
  const { t } = useTranslation()
  const { defaultMarket } = useAvailableMarkets()
  const [market, setMarket] = useState(startMarket ?? defaultMarket)
  const [searchValue, setSearchValue] = useState('')
  const watchedSymbols = useWatchlistsStore((s) => s.allSymbolsSet)
  const [, setAssetClassMap] = usePersistedState<Record<string, string>>(
    'pair-picker.assetClassMap',
    {},
  )

  const select = useCallback(
    (entry: PairEntry) => {
      // A row's own venue wins where it has one: a token IS its chain and an
      // outcome IS the venue that lists it. Everything else takes the venue
      // from the menu.
      const ref = entryToMarketRef(entry, market)
      if (entry.assetClass) {
        const cls = entry.assetClass
        setAssetClassMap((prev) => ({ ...prev, [entry.symbol]: cls }))
      }
      onPick({ pairKey: ref.id, market: ref.market })
    },
    [market, onPick, setAssetClassMap],
  )

  // Typed a symbol, pressed Enter: the first row is what was meant.
  const rows = useRef<HTMLDivElement>(null)
  const takeFirst = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
    if (!searchValue.trim()) return
    event.preventDefault()
    rows.current?.querySelector('button')?.click()
  }

  return (
    <div className={cn('flex min-h-0 flex-col', className)}>
      <div className="flex shrink-0 items-center gap-1 rounded-chip bg-well pr-1 pl-2.5">
        <Search aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        <input
          autoFocus
          aria-label={t('layout.searchPairs')}
          className="h-9 min-w-0 flex-1 bg-transparent px-1 text-[13px] outline-none placeholder:text-muted-foreground"
          onChange={(event) => setSearchValue(event.target.value)}
          onKeyDown={takeFirst}
          placeholder={t('layout.searchPairs')}
          value={searchValue}
        />
        <VenueMenu onChange={setMarket} value={market} />
      </div>
      <div ref={rows} className="mt-1.5 min-h-0 flex-1 overflow-y-auto">
        <PairSearchResults
          maxResults={maxResults}
          onSelect={select}
          searchValue={searchValue}
          watchedSymbols={watchedSymbols}
        />
      </div>
    </div>
  )
}

/** Where the market is read from. Nothing to choose with one venue. */
function VenueMenu({
  onChange,
  value,
}: {
  onChange: (market: string) => void
  value: string
}) {
  const { t } = useTranslation()
  const { markets } = useAvailableMarkets()
  // Two plugins can serve one chain, which is one place to a reader.
  const venues = useMemo(
    () => [...new Map(markets.map((m) => [m.value, m])).values()],
    [markets],
  )
  if (venues.length < 2) return null
  const current = venues.find((venue) => venue.value === value)

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t('layout.panePicker.market')}
        className="flex h-7 max-w-[45%] shrink-0 items-center gap-1.5 rounded-pick bg-raised px-2 text-[13px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <VenueMark url={current?.iconUrl} />
        <span className="truncate">{current?.label ?? value}</span>
        <ChevronDown
          aria-hidden
          className="size-3.5 shrink-0 text-muted-foreground"
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-72 min-w-48">
        {venues.map((venue) => (
          <DropdownMenuItem
            key={venue.value}
            onClick={() => onChange(venue.value)}
          >
            <VenueMark url={venue.iconUrl} />
            <span className="flex-1">{venue.label}</span>
            {venue.value === value && <Check aria-hidden className="size-4" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function VenueMark({ url }: { url?: string }) {
  if (!url) return null
  return (
    <img
      alt=""
      className="size-4 shrink-0 rounded-[4px] object-contain"
      src={url}
    />
  )
}
