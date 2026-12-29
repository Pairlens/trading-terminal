// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The controls that belong to the instrument on screen, and who shows them.
 *
 * Venue, account, watchlist star and alert bell sit in the chart's price
 * header, next to the name and the price they are about. But a board is the
 * user's to arrange, and one without a chart still has to say which venue an
 * order goes to and from which account. So the header CLAIMS the controls while
 * it is mounted, and the top bar shows them whenever nobody has.
 *
 * A claim is made in a layout effect, before the first paint, and what stands
 * in for a chart whose code is still on its way makes it too
 * (`layout-pane-renderer.tsx`), so the controls never appear in one place and
 * jump to the other.
 */
import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
} from 'react'
import type { ReactNode } from 'react'
import type {
  InstrumentClass,
  InstrumentRef,
} from '@pairlens/shared/market-ref'
import type { MarketOption } from '@/hooks/use-available-markets'

export type InstrumentDesk = {
  /** The instrument's own identity: what the star saves. */
  pairKey: string
  /**
   * What is actually streaming, when that is not the same thing. A prediction
   * pair is an EVENT and an event has no book, so an alert binds to the
   * selected answer while the star stays on the question.
   */
  streamPairKey: string
  market: string
  marketOptions: Array<MarketOption>
  assetClass: InstrumentClass
  isWatched: boolean
  /** What the star keeps: the instrument, without its venue. */
  watchRef: InstrumentRef
  onMarketChange: (market: string) => void
  /** Speculative pre-connect when a venue in the dropdown is hovered. */
  onMarketHover?: (market: string) => void
}

type InstrumentDeskValue = {
  desk: InstrumentDesk
  claimed: boolean
  claim: () => () => void
}

const InstrumentDeskContext = createContext<InstrumentDeskValue | null>(null)

export function InstrumentDeskProvider({
  desk,
  children,
}: {
  desk: InstrumentDesk
  children: ReactNode
}) {
  const [claims, setClaims] = useState(0)
  const claim = useCallback(() => {
    setClaims((n) => n + 1)
    return () => setClaims((n) => n - 1)
  }, [])
  const claimed = claims > 0
  const value = useMemo(
    () => ({ desk, claimed, claim }),
    [desk, claimed, claim],
  )
  return (
    <InstrumentDeskContext.Provider value={value}>
      {children}
    </InstrumentDeskContext.Provider>
  )
}

/** The desk, when nobody closer to the price is showing its controls. */
export function useUnclaimedDesk(): InstrumentDesk | null {
  const value = useContext(InstrumentDeskContext)
  return value && !value.claimed ? value.desk : null
}

/** Take the controls for as long as `active` holds. */
export function useClaimedDesk(active: boolean): InstrumentDesk | null {
  const value = useContext(InstrumentDeskContext)
  const claim = value?.claim
  useLayoutEffect(() => {
    if (active && claim) return claim()
  }, [active, claim])
  return active ? (value?.desk ?? null) : null
}

/** Whether a pane is showing the page's own instrument on the page's venue. */
export function useDeskMatches(pairKey: string, market: string): boolean {
  const desk = useContext(InstrumentDeskContext)?.desk
  return desk?.streamPairKey === pairKey && desk.market === market
}
