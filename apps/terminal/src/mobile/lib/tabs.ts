// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The five tabs, from left to right. A leaf of its own, because the outline a
 * build draws into the page needs them without the app.
 */
import { ArrowRightLeft, CandlestickChart, Compass, Star } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { MobileTab } from '../mobile-focus-context'

export const TABS: ReadonlyArray<{
  id: MobileTab
  icon: LucideIcon | null
  labelKey: string
}> = [
  { id: 'watchlist', icon: Star, labelKey: 'mobile.shell.tabs.watchlist' },
  { id: 'trade', icon: ArrowRightLeft, labelKey: 'mobile.shell.tabs.trade' },
  {
    id: 'chart',
    icon: CandlestickChart,
    labelKey: 'mobile.shell.tabs.chart',
  },
  { id: 'copilot', icon: null, labelKey: 'mobile.shell.tabs.copilot' },
  { id: 'discover', icon: Compass, labelKey: 'mobile.shell.tabs.discover' },
]
