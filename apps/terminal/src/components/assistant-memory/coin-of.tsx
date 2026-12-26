// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { parseMarketRef } from '@pairlens/shared/market-ref'

import type { Idea } from '@/lib/assistant-memory/memory'
import { PairAvatar } from '@/components/pair-picker/pair-avatar'

/** Whose idea it is about: its coin, its company, its token. */
export function CoinOf({
  idea,
  className,
}: {
  idea: Idea
  className?: string
}) {
  const ref = parseMarketRef(idea.ref)
  return (
    <PairAvatar
      assetClass={ref?.cls}
      base={ref?.id.split('-')[0] ?? idea.symbol}
      className={className}
      market={ref?.market}
      size="xs"
    />
  )
}
