// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The kinds of market in the order Discover shows them. A leaf of its own,
 * because the outline a build draws into the page needs it without the app.
 */
import type { InstrumentClass } from '@pairlens/shared/market-ref'

export const TILE_ORDER: ReadonlyArray<InstrumentClass> = [
  'spot',
  'stocks',
  'perp',
  'dex',
  'prediction',
  'memecoin',
]
