// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What you have open, as tabs in the top bar.
 *
 * The open one is a solid block in its asset class's colour, the same colour
 * the rail wears beside it. The others carry their class in the icon only,
 * then a name and a live price, so a trader with five instruments up reads all
 * five without leaving the one on screen.
 *
 * Clicking the open tab is how you change instrument, as the pair chip always
 * did. The plus opens the same search for another one.
 */
import { memo, useCallback, useEffect, useMemo, useRef } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { Plus, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { formatMarketRef } from '@pairlens/shared/market-ref'
import { cn } from '@pairlens/ui'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@pairlens/ui/components/ui/tooltip'
import type { MarketRef } from '@pairlens/shared/market-ref'
import type { TickDirection } from '@/hooks/use-live-pair-price'
import type { SessionPhase } from '@/lib/equities/session'

import {
  HEADER_ICON,
  HEADER_TAB,
  HEADER_TAB_ON,
} from '@/components/chrome/header-chrome'
import { PairSymbol } from '@/components/pair-picker/pair-avatar'
import { PairSwitcher } from '@/components/pair-picker/pair-switcher'
import { useEquitySession } from '@/hooks/use-equity-session'
import { useLivePairPrice } from '@/hooks/use-live-pair-price'
import { usePersistedState } from '@/hooks/use-persisted-state'
import { assetClassIcon } from '@/lib/asset-class/icons'
import { assetClassVisual } from '@/lib/asset-class/visuals'
import { formatBookPrice, formatPredictionPrice } from '@/lib/format-price'
import {
  INSTRUMENT_TABS_KEY,
  closeTab,
  openTab,
  readTabs,
  sameInstrument,
  seedTabs,
} from '@/lib/instrument-tabs'
import { chartLinkProps } from '@/lib/market-ref/link'
import {
  useRecentPairs,
  useRecentTickersMarqueeEnabled,
} from '@/lib/recent-tickers'

type InstrumentTabsProps = {
  current: MarketRef
  /** Speculative pre-connect when a result is dwelled on in the search. */
  onPairHover?: (pair: string) => void
}

export function InstrumentTabs({ current, onPairHover }: InstrumentTabsProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [recents] = useRecentPairs()
  const [others] = useRecentTickersMarqueeEnabled()
  const [stored, setStored] = usePersistedState<Array<string> | null>(
    INSTRUMENT_TABS_KEY,
    null,
  )

  // Every way of getting here opens a tab: the search, a link, a watchlist row.
  useEffect(() => {
    setStored((prev) => openTab(prev ?? seedTabs(recents), current))
    // The seed only matters while there is no list, and the list is what stops
    // it mattering.
  }, [current, setStored])

  const tabs = useMemo(() => {
    const open = readTabs(openTab(stored ?? seedTabs(recents), current))
    return others ? open : open.filter((tab) => sameInstrument(tab, current))
  }, [stored, recents, current, others])

  const handleSelect = useCallback(
    (ref: MarketRef) => void navigate(chartLinkProps(ref)),
    [navigate],
  )
  const handleClose = useCallback(
    (ref: MarketRef) => {
      const { tabs: rest, next } = closeTab(stored ?? [], ref)
      setStored(rest)
      if (sameInstrument(ref, current)) {
        void navigate(next ? chartLinkProps(next) : { to: '/' })
      }
    },
    [stored, setStored, current, navigate],
  )

  // The open tab is always in view, however many there are.
  const rowRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    rowRef.current
      ?.querySelector('[data-open-tab]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [current, tabs.length])

  const visual = assetClassVisual(current.cls)
  const Icon = assetClassIcon(current.cls)
  const detail = useSessionDetail(current)

  return (
    <div className="flex min-w-0 shrink items-center gap-1">
      <div
        ref={rowRef}
        role="group"
        aria-label={t('terminal.recentlyViewed')}
        className="no-scrollbar flex min-w-0 items-center gap-1 overflow-x-auto"
      >
        {tabs.map((ref) =>
          sameInstrument(ref, current) ? (
            <Tooltip key="open">
              <PairSwitcher
                pairKey={current.id}
                assetClass={current.cls}
                market={current.market}
                onPairHover={onPairHover}
                trigger={
                  <TooltipTrigger
                    render={
                      <button
                        type="button"
                        data-open-tab={formatMarketRef(current)}
                        aria-current="page"
                        // `min-w-0` + `max-w`, not `shrink-0`: a prediction
                        // title is as long as its question, and one that
                        // refuses to shrink pushes everything else off the bar.
                        className={cn(
                          HEADER_TAB_ON,
                          visual.fill,
                          'max-w-[min(26rem,40vw)] cursor-pointer',
                        )}
                        aria-label={t('pairPicker.switchPair')}
                      />
                    }
                  />
                }
              >
                <Icon className="size-4 shrink-0" strokeWidth={2.25} />
                <PairSymbol
                  symbol={current.id}
                  assetClass={current.cls}
                  market={current.market}
                  className="min-w-0 font-sans font-bold *:text-inherit!"
                />
                <span className="shrink-0">{t(visual.labelKey)}</span>
                {detail && (
                  <span className="shrink-0 font-normal">{detail}</span>
                )}
              </PairSwitcher>
              {/* The class changes what a click costs you, so what it means
                  is one hover away. */}
              <TooltipContent side="bottom" align="start">
                <p className="font-medium">{t(visual.nameKey)}</p>
                <p className="max-w-56 text-xs text-muted-foreground">
                  {t(visual.descriptionKey)}
                </p>
              </TooltipContent>
            </Tooltip>
          ) : (
            <OtherTab
              key={formatMarketRef(ref)}
              marketRef={ref}
              onSelect={handleSelect}
              onClose={handleClose}
            />
          ),
        )}
      </div>
      <PairSwitcher
        pairKey={current.id}
        assetClass={current.cls}
        market={current.market}
        onPairHover={onPairHover}
        trigger={
          <button
            type="button"
            className={HEADER_ICON}
            aria-label={t('terminal.openAnother')}
            title={t('terminal.openAnother')}
          />
        }
      >
        <Plus className="size-4" />
      </PairSwitcher>
    </div>
  )
}

/** Static keys, because the i18n audit cannot follow a template literal. */
const SESSION_DETAIL: Record<SessionPhase, string | null> = {
  pre: 'session.statePre',
  // Said only when it is the exception: this order is going into pre-market.
  rth: null,
  post: 'session.statePost',
  closed: 'session.stateClosed',
}

/** A market out of hours changes the trade. (A token's chain is already said by
 *  its symbol.) */
function useSessionDetail(ref: MarketRef): string | null {
  const { t } = useTranslation()
  // Only a stock pays for the calendar; elsewhere the hook is inert.
  const session = useEquitySession({ enabled: ref.cls === 'stocks' })
  if (ref.cls !== 'stocks' || !session.state) return null
  const key = SESSION_DETAIL[session.state.phase]
  return key ? t(key) : null
}

// Memoized: each tab re-renders on its own tick only, so one busy pair never
// repaints the row.
const OtherTab = memo(function OtherTab({
  marketRef,
  onSelect,
  onClose,
}: {
  marketRef: MarketRef
  onSelect: (ref: MarketRef) => void
  onClose: (ref: MarketRef) => void
}) {
  const { t } = useTranslation()
  const { price, direction, outcomeLabel } = useLivePairPrice(
    marketRef.id,
    marketRef.market,
  )
  const Icon = assetClassIcon(marketRef.cls)
  const isPrediction = outcomeLabel !== null

  return (
    <span className="group/tab relative flex shrink-0">
      <button
        type="button"
        className={HEADER_TAB}
        onClick={() => onSelect(marketRef)}
        // Middle click closes, like every other tab in the world.
        onAuxClick={(event) => {
          if (event.button === 1) onClose(marketRef)
        }}
      >
        <Icon
          className={cn(
            'size-4 shrink-0',
            assetClassVisual(marketRef.cls).text,
          )}
          strokeWidth={2}
        />
        <PairSymbol
          symbol={marketRef.id}
          assetClass={marketRef.cls}
          market={marketRef.market}
          className="max-w-44 min-w-0 font-sans font-medium text-foreground *:text-inherit!"
        />
        {/* A prediction carries two things where every other tab carries one:
            the question, and which answer the number belongs to. Without it a
            63¢ reads as the price of Yes even when No is leading. */}
        {isPrediction && (
          <span className="max-w-24 shrink-0 truncate text-xs">
            {outcomeLabel}
          </span>
        )}
        {price != null && (
          <span
            className={cn(
              'font-mono text-xs font-normal tabular-nums transition-colors duration-300',
              TICK_CLASS[direction ?? 'none'],
            )}
          >
            {isPrediction
              ? formatPredictionPrice(price)
              : formatBookPrice(price)}
          </span>
        )}
      </button>
      {/* Over the price, not beside it: the row never changes width under the
          pointer. */}
      <button
        type="button"
        onClick={() => onClose(marketRef)}
        aria-label={t('terminal.closeTab', { symbol: marketRef.id })}
        className="absolute inset-y-1 right-1 flex w-6 cursor-pointer items-center justify-center rounded-pick bg-raised text-foreground opacity-0 transition-opacity group-hover/tab:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
      >
        <X className="size-3.5" strokeWidth={2.25} />
      </button>
    </span>
  )
})

const TICK_CLASS: Record<NonNullable<TickDirection> | 'none', string> = {
  up: 'text-up',
  down: 'text-down',
  none: 'text-muted-foreground',
}
