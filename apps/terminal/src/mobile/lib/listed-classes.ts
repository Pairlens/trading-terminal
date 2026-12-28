// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useMemo } from 'react'

import { TILE_ORDER } from './tile-order'
import type { InstrumentClass } from '@pairlens/shared/market-ref'
import { useDiscoverySections } from '@/hooks/use-discovery-sections'

/** The kinds of market this phone can list, in the order they are shown. */
export function useListedClasses(): Array<InstrumentClass> {
  const { sections } = useDiscoverySections()
  return useMemo(
    () => TILE_ORDER.filter((cls) => sections.some((s) => s.id === cls)),
    [sections],
  )
}
