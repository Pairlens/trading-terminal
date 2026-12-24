// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Which tab is on stage, and which one is still on its way off.
 *
 * The one you came from stays mounted for as long as its move takes. Both are
 * worked out while rendering, not in an effect, so there is never a frame with
 * the new tab and without the old one.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { MobileTab } from '../mobile-focus-context'

/** What is under Discover and the assistant is the chart, or the sheet. */
type SheetTab = 'watchlist' | 'trade'

export type StageState = {
  tab: MobileTab
  /** The tab still leaving. */
  from: MobileTab | null
  turn: number
}

export function sheetTab(tab: MobileTab | null): SheetTab | null {
  return tab === 'watchlist' || tab === 'trade' ? tab : null
}

export function isLayer(tab: MobileTab | null): boolean {
  return tab === 'copilot' || tab === 'discover'
}

/**
 * The tab the chart, the price and the sheet are dressed for. Under Discover
 * and the assistant nothing changes until they cover it.
 */
export function groundTab(stage: Pick<StageState, 'tab' | 'from'>): MobileTab {
  if (!isLayer(stage.tab)) return stage.tab
  return stage.from && !isLayer(stage.from) ? stage.from : 'chart'
}

export function useStage(active: MobileTab): {
  stage: StageState
  /** Let the old tab go, once its move has had this long. */
  played: (ms: number) => void
} {
  const [stage, setStage] = useState<StageState>({
    tab: active,
    from: null,
    turn: 0,
  })
  if (stage.tab !== active) {
    setStage({ tab: active, from: stage.tab, turn: stage.turn + 1 })
  }

  const turn = useRef(stage.turn)
  turn.current = stage.turn
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const played = useCallback((ms: number) => {
    const mine = turn.current
    if (timer.current) clearTimeout(timer.current)
    const leave = () =>
      setStage((now) => (now.turn === mine ? { ...now, from: null } : now))
    if (ms === 0) leave()
    else timer.current = setTimeout(leave, ms)
  }, [])
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )
  return { stage, played }
}
