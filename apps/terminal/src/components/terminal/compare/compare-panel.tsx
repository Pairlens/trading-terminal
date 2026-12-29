// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Compare: what to hold the pair on the chart against.
 *
 * A panel beside the chart and not a window over it, so a pair that is pointed
 * at in the list is already drawn on the candles, and three of them take three
 * presses. What is compared stands at the bottom, in the colours of its lines.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@pairlens/ui'

import { CompareRow } from './compare-row'
import { ComparedLines } from './compared-lines'
import { useCompareOffers } from './use-compare-offers'
import { VenueKey } from './venue-key'
import type { Chart } from '@pairlens/fast-financial-charts/types'
import type { KeyboardEvent, RefObject } from 'react'
import type { CompareKind, CompareOffer } from './use-compare-offers'
import type { ChartEvents } from '@/components/terminal/indicators/chart-readings'
import type { CompareSymbol } from '@/hooks/use-chart-terminal-state'
import type { PairEntry } from '@/components/pair-picker/pair-picker-data'
import { SourceLogo } from '@/components/omni-search/search-sources'
import { useSearchPrices } from '@/components/omni-search/use-search-prices'
import {
  ASSET_CLASS_FILTER_FOR,
  pinSelectedEntry,
} from '@/components/pair-picker/pair-picker-data'
import { SnapshotAgeFooter } from '@/components/pair-picker/snapshot-age-footer'
import {
  ChartSide,
  ChartSidePanel,
  ChartSideSearch,
} from '@/components/terminal/chart-side/chart-side'
import { compareSeriesId } from '@/hooks/use-chart-terminal-state'
import { useMarketCredentialGate } from '@/hooks/use-market-credential-gate'
import { track } from '@/lib/analytics-events'
import { assetClassVisual } from '@/lib/asset-class/visuals'
import { useChartActions, useChartConfig } from '@/lib/chart-terminal-context'
import { nextCompareHue } from '@/lib/drawing-look'
import { flyInto } from '@/lib/motion/fly-into'

/** Resting on a row this long draws it. Each one is a request to a venue. */
const DWELL_MS = 160
/** After a press the list may move under a still pointer. */
const SETTLE_MS = 160
/** This close to its end, a long list fetches what comes next. */
const NEAR_END_PX = 400

/** Looked at before they are added. The candles of a token come out of the
    few requests its swap ticket quotes from, so those wait for a press. */
const DRAWN_AHEAD = new Set(['spot', 'perp', 'stocks'])

type ComparePanelProps = {
  open: boolean
  onClose: () => void
  pairKey: string
  chartRef: RefObject<Chart | null>
  events: ChartEvents
}

export function ComparePanel(props: ComparePanelProps) {
  // Kept from one visit to the next: whoever holds coins against stocks does
  // it again.
  const [kind, setKind] = useState<CompareKind>('all')
  return (
    <ChartSide open={props.open} slim>
      <Panel {...props} kind={kind} setKind={setKind} />
    </ChartSide>
  )
}

/** The compared pair a row stands for, wherever its candles come from. */
const lineOf = (offer: CompareOffer, compared: ReadonlyArray<CompareSymbol>) =>
  compared.find((entry) => compareSeriesId(entry) === offer.id) ??
  compared.find((entry) => entry.pairKey === offer.pairKey)

function Panel({
  open,
  onClose,
  pairKey,
  chartRef,
  events,
  kind,
  setKind,
}: ComparePanelProps & {
  kind: CompareKind
  setKind: (kind: CompareKind) => void
}) {
  const { t } = useTranslation()
  const { market, compareSymbols } = useChartConfig()
  const { addCompareSymbol, removeCompareSymbol, previewCompareSymbol } =
    useChartActions()

  const [query, setQuery] = useState('')
  const [at, setAt] = useState(-1)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const linesRef = useRef<HTMLDivElement>(null)
  const dwelling = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pressedAt = useRef(0)
  /** What the pointer or the arrow keys were last on. A search lights its first
   * row up before anybody has been there. */
  const visited = useRef<string | null>(null)

  const { groups, kinds, searching, more } = useCompareOffers({
    pairKey,
    market,
    query,
    kind,
  })
  const offers = useMemo(
    () => groups.flatMap((group) => group.offers),
    [groups],
  )
  const marketOf = useCallback(
    (entry: PairEntry) =>
      offers.find((offer) => offer.entry === entry)?.market ?? market,
    [offers, market],
  )
  const { priceOf } = useSearchPrices(marketOf)
  const nextColor = nextCompareHue(compareSymbols.map((entry) => entry.color))

  useEffect(() => {
    if (open) inputRef.current?.focus({ preventScroll: true })
  }, [open])

  // ── Drawing before adding ────────────────────────────────────────────

  const stopDwelling = () => {
    if (dwelling.current) clearTimeout(dwelling.current)
    dwelling.current = null
  }
  const rest = useCallback(
    () => previewCompareSymbol(null),
    [previewCompareSymbol],
  )
  const show = (offer: CompareOffer | undefined) => {
    stopDwelling()
    visited.current = offer?.id ?? null
    if (
      !offer ||
      lineOf(offer, compareSymbols) ||
      !DRAWN_AHEAD.has(offer.cls)
    ) {
      return rest()
    }
    dwelling.current = setTimeout(() => previewCompareSymbol(offer), DWELL_MS)
  }

  // Whatever is only being looked at goes when the panel does.
  useEffect(() => {
    if (!open) rest()
  }, [open, rest])
  useEffect(
    () => () => {
      if (dwelling.current) clearTimeout(dwelling.current)
      rest()
    },
    [rest],
  )

  // ── Adding, removing, looking around ─────────────────────────────────

  const rowAt = (index: number) =>
    listRef.current?.querySelector(`[data-row="${index}"]`)

  const press = (offer: CompareOffer) => {
    pressedAt.current = performance.now()
    visited.current = offer.id
    stopDwelling()
    const line = lineOf(offer, compareSymbols)
    if (line) {
      rest()
      removeCompareSymbol(compareSeriesId(line))
      return
    }
    pinSelectedEntry(offer.entry)
    addCompareSymbol(offer)
    track('compare_added', {
      asset_class: offer.cls,
      from: query.trim() ? 'search' : 'list',
    })
    void flyInto(rowAt(offers.indexOf(offer)), () => {
      const block = linesRef.current?.querySelector(
        `[data-line="${CSS.escape(offer.id)}"]`,
      )
      block?.scrollIntoView({ block: 'nearest' })
      return block
    })
  }

  const leave = () => {
    stopDwelling()
    visited.current = null
    rest()
  }

  const toTop = () => {
    leave()
    if (listRef.current) listRef.current.scrollTop = 0
  }

  const choose = (next: CompareKind) => {
    toTop()
    setKind(next)
    setAt(query.trim() ? 0 : -1)
    inputRef.current?.focus({ preventScroll: true })
  }

  const search = (value: string) => {
    toTop()
    setQuery(value)
    setAt(value.trim() ? 0 : -1)
  }

  const walk = (index: number) => {
    if (offers.length === 0) return
    const next = Math.max(0, Math.min(offers.length - 1, index))
    setAt(next)
    rowAt(next)?.scrollIntoView({ block: 'nearest' })
    show(offers[next])
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      onClose()
      return
    }
    if (event.target !== inputRef.current) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      walk(at + (event.key === 'ArrowDown' ? 1 : -1))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      const offer = offers[Math.max(0, at)]
      if (offer) press(offer)
    }
  }

  const waiting = offers.length === 0 && searching
  const shares = kind === 'stocks' ? offers[0]?.market : undefined

  return (
    <ChartSidePanel
      label={t('chart.compare.short')}
      open={open}
      onKeyDown={onKeyDown}
    >
      <ChartSideSearch
        inputRef={inputRef}
        value={query}
        onChange={search}
        placeholder={t('chart.compare.searchPlaceholder')}
        closeLabel={t('chart.compare.close')}
        onClose={onClose}
      />

      {kinds.length > 1 ? (
        <div className="compare-kinds">
          {(['all', ...kinds] as Array<CompareKind>).map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={kind === id}
              className={cn(
                'compare-kind',
                kind === id &&
                  (id === 'all' ? 'bg-solid' : assetClassVisual(id).fill),
              )}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(id)}
            >
              {t(
                `markets.assetClass.${id === 'all' ? id : ASSET_CLASS_FILTER_FOR[id]}`,
              )}
            </button>
          ))}
        </div>
      ) : null}

      <div
        ref={listRef}
        role="listbox"
        aria-multiselectable
        aria-busy={waiting}
        aria-label={t('chart.compare.short')}
        className="compare-list"
        onScroll={(event) => {
          const { scrollHeight, scrollTop, clientHeight } = event.currentTarget
          if (scrollHeight - scrollTop - clientHeight < NEAR_END_PX) more()
        }}
        onPointerLeave={() => {
          leave()
          setAt(-1)
        }}
      >
        {shares ? <AccountFirst market={shares} /> : null}
        {groups.map((group) => (
          <div
            key={group.id}
            role="group"
            aria-label={group.label ?? undefined}
          >
            {group.label ? (
              <div className="compare-group">{group.label}</div>
            ) : null}
            {group.offers.map((offer) => {
              const index = offers.indexOf(offer)
              return (
                <CompareRow
                  key={offer.id}
                  offer={offer}
                  index={index}
                  color={lineOf(offer, compareSymbols)?.color ?? null}
                  nextColor={nextColor}
                  current={index === at}
                  elsewhere={offer.market !== market}
                  named={kind === 'all'}
                  price={priceOf(offer.entry)}
                  onPoint={() => {
                    if (index === at && visited.current === offer.id) return
                    if (performance.now() - pressedAt.current < SETTLE_MS) {
                      return
                    }
                    setAt(index)
                    show(offer)
                  }}
                  onPress={() => press(offer)}
                />
              )
            })}
          </div>
        ))}
        {offers.length > 0 ? null : waiting ? (
          <RowsToCome />
        ) : (
          <p className="px-2.5 py-3.5 text-[13px] text-muted-foreground">
            {t('pairPicker.noPairsFound')}
          </p>
        )}
        <SnapshotAgeFooter visible={query.trim() !== ''} />
      </div>

      <ComparedLines ref={linesRef} chartRef={chartRef} events={events} />
    </ChartSidePanel>
  )
}

/** Said once over the list, where no row of it has a price without one. */
function AccountFirst({ market }: { market: string }) {
  const { t } = useTranslation()
  const { state, venueLabel } = useMarketCredentialGate(market)
  if (state === 'ok') return null
  return (
    <VenueKey
      className="compare-account"
      market={market}
      sealed={state === 'sealed'}
    >
      <SourceLogo id={market} className="size-7 rounded-pick" />
      <span className="min-w-0 flex-1">
        {t(`layout.paneCredentials.${state}Title`, { venue: venueLabel })}
      </span>
      <ArrowRight aria-hidden className="size-4 shrink-0" />
    </VenueKey>
  )
}

/** The shape of the list, while a venue is still being asked for it. */
function RowsToCome() {
  return [0, 1, 2, 3, 4, 5].map((row) => (
    <div key={row} aria-hidden className="compare-row animate-pulse">
      <span className="size-7 shrink-0 rounded-full bg-raised" />
      <span className="flex flex-col gap-1.5">
        <span className="h-3 w-24 rounded-[4px] bg-raised" />
        <span className="h-2.5 w-16 rounded-[4px] bg-raised" />
      </span>
    </div>
  ))
}
