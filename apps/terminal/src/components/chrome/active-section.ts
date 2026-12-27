// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useRouterState } from '@tanstack/react-router'
import { parseMarketRefPath } from '@pairlens/shared/market-ref'

import type { RailSection } from './rail-chrome'

/**
 * Whether a path is a trading page.
 *
 * Two routes render one: the canonical qualified one (`/spot/okx/BTC-USDT`)
 * and `/pair/$pair`, which resolves a bare symbol to a venue and exists for
 * legacy links. Matching only the second is what left the rail lit on Home
 * while a chart was open, and with it the window title and the section tour,
 * both of which read the same value.
 */
function isChartPath(pathname: string): boolean {
  return pathname.startsWith('/pair/') || parseMarketRefPath(pathname) !== null
}

/** The page of each section. Discovery is what is left when none fits. */
const SECTION_PATHS: Array<[prefix: string, section: RailSection]> = [
  ['/notifications', 'notifications'],
  ['/plugins', 'plugins'],
  ['/accounts', 'accounts'],
  ['/workflows', 'workflows'],
  ['/indicators', 'indicators'],
  ['/research', 'research'],
  ['/bots', 'bots'],
  ['/workspace-store', 'workspace-store'],
  ['/workspace/', 'workspaces'],
]

/** The section of the rail a path belongs to. */
export function sectionOfPath(pathname: string): RailSection {
  const page = SECTION_PATHS.find(([prefix]) => pathname.startsWith(prefix))
  return page?.[1] ?? (isChartPath(pathname) ? 'charts' : 'pairs')
}

/**
 * Where you are. It answers with the section and not with the address, so
 * going from one chart to the next renders nothing that only asks this.
 */
export function useActiveSection(): RailSection {
  return useRouterState({ select: (s) => sectionOfPath(s.location.pathname) })
}
