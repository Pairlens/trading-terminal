// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Everything there is to trade, or one kind of it.
 *
 * Discover's tiles and its "All pairs" both land here. The kinds do not come
 * from one place: spot, stocks and perps are the app's catalog, pools are
 * ranked per chain by the on-chain provider, and memecoins are the four stages
 * of a launchpad. So each has its own list, and they share the frame and the
 * row. Predictions have a screen of their own, because an event is a question
 * and not a pair.
 *
 * Every list owns its scroller instead of leaving it to the frame, so the
 * field above it stays put while a finger flicks through nine hundred rows.
 */
import { memo } from 'react'

import { CatalogList } from './markets/catalog-list'
import { LaunchpadList } from './markets/launchpad-list'
import { PoolList } from './markets/pool-list'
import type { MobileOverlay } from '../mobile-focus-context'

export default memo(function MarketsScreen({
  overlay,
  onClose,
}: {
  overlay: Extract<MobileOverlay, { kind: 'markets' }>
  onClose: () => void
}) {
  if (overlay.cls === 'dex') return <PoolList onClose={onClose} />
  if (overlay.cls === 'memecoin') {
    return <LaunchpadList coin={overlay.coin ?? null} onClose={onClose} />
  }
  return <CatalogList cls={overlay.cls} onClose={onClose} />
})
