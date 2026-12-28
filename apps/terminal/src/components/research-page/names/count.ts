// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { InstrumentClass } from '@pairlens/shared/market-ref'

import { track } from '@/lib/analytics-events'

const looked = new Set<string>()

/**
 * Somebody opened a name of a report. A closer look counts once per kind and
 * visit: how many of them one reader opens says nothing.
 */
export function countName(as: 'look' | 'chart', kind: InstrumentClass): void {
  if (as === 'look') {
    if (looked.has(kind)) return
    looked.add(kind)
  }
  track('research_name_opened', { as, kind })
}
