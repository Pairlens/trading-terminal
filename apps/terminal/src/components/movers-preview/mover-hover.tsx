// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The closer look at a row of a movers list, beside it on a board. How it
 * opens and where it stands is `hover-card/row-hover.tsx`; what is on it is a
 * card for each kind of thing that can move.
 */
import type { ReactNode, RefObject } from 'react'

import { HoverCard, useRowHover } from '@/components/hover-card/row-hover'
import { track } from '@/lib/analytics-events'

type MoverKind = 'coin' | 'stock' | 'perp' | 'odds' | 'nft' | 'listing'

/** Once a kind and a visit: how many cards one reader opens says nothing. */
const counted = new Set<MoverKind>()

export function MoverHover({
  children,
  kind,
  list,
}: {
  /** The card of a row, by its `data-peek`. Null where it has none. */
  children: (id: string) => ReactNode
  kind: MoverKind
  /** What scrolls. */
  list: RefObject<HTMLElement | null>
}) {
  const { look } = useRowHover(list, () => {
    if (counted.has(kind)) return
    counted.add(kind)
    track('mover_preview_opened', { kind })
  })
  const card = look && children(look.id)
  if (!card || !list.current) return null
  return (
    <HoverCard list={list.current} look={look}>
      {card}
    </HoverCard>
  )
}
