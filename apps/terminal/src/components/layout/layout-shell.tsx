// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { Board } from './board/board'
import { DesktopOnlyState } from './desktop-only-state'
import type { ReactNode } from 'react'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { useActivePair } from '@/lib/active-pair-context'
import {
  useOptionalChartActions,
  useOptionalChartConfig,
} from '@/lib/chart-terminal-context'

/**
 * The ground the columns float on.
 *
 * Inset 10px on the right and at the bottom, none at the top or on the left:
 * the columns hang straight off the bar and off the rail, so the board reads as
 * one continuation of the chrome rather than a card sitting inside a frame. The ground itself is
 * `--background` — the same value as the app behind it, which is what makes
 * the gaps between columns read as air and not as gutters.
 */
const BOARD = 'relative flex min-h-0 flex-1 pr-2.5 pb-2.5'

/**
 * The workspace, or a wall in front of it.
 *
 * Every pane in a workspace streams from the selected venue, and four venues
 * are unreachable from a browser build. Only the chart ever said so; the
 * orderbook, tape, depth and trade panes just kept their last frame and looked
 * alive. Rather than teach each pane the same lesson, the venue is checked
 * once here and the whole workspace is replaced — the panes below are never
 * mounted, so nothing subscribes to a stream that cannot open.
 *
 * The check is the venue's DECLARED reach, known before anything subscribes,
 * so there is no flash of panes that then die. A connector that refuses
 * without declaring it (a third-party one) still surfaces in the chart's own
 * `desktopOnly` branch, which is the narrower backstop.
 *
 * `DesktopOnlyGate` wraps rather than inlines so this component keeps its
 * distance from ChartConfigContext: the gate re-renders when chart config
 * changes, but `children` is the same element it was handed, so React skips
 * the layout tree underneath it.
 */
export function LayoutShell() {
  return (
    <DesktopOnlyGate>
      <div className={BOARD}>
        <Board />
      </div>
    </DesktopOnlyGate>
  )
}

function DesktopOnlyGate({ children }: { children: ReactNode }) {
  const { markets } = useAvailableMarkets()
  // The pair the workspace is on, so the venues offered below can be checked
  // against it. Null on a board with no active pair, which is exactly when
  // there is nothing to check.
  const { activePair } = useActivePair()
  // Optional reads: ChartTerminalAutoProvider deliberately mounts no chart
  // terminal when there is no active pair (the discovery workspace), and
  // with no market selected there is nothing to gate.
  const config = useOptionalChartConfig()
  const actions = useOptionalChartActions()

  if (!config || !actions) return children

  if (markets.find((m) => m.value === config.market)?.desktopOnly) {
    return (
      <DesktopOnlyState
        market={config.market}
        onSelectMarket={actions.setMarket}
        pairKey={activePair?.pairKey}
      />
    )
  }
  return children
}
