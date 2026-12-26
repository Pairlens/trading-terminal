// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { parseMarketRef } from '@pairlens/shared/market-ref'

import type { PriceLine } from '@pairlens/fast-financial-charts/types'
import { usePaintedMode } from '@/hooks/use-painted-mode'
import { ideaLabels } from '@/lib/assistant-memory/idea-words'
import { ideasIn, isInPlay } from '@/lib/assistant-memory/memory'
import { ASSISTANT_HUE, ASSISTANT_HUE_LIGHT } from '@/lib/drawing-look'
import { useAssistantMemoryStore } from '@/stores/assistant-memory-store'

/** The two prices of each idea in play about this instrument, on its chart. */
export function useIdeaPriceLines(
  market: string,
  pairKey: string,
): Array<PriceLine> {
  const { t } = useTranslation()
  const mode = usePaintedMode()
  const memory = useAssistantMemoryStore((state) => state.memory)
  return useMemo(() => {
    if (!memory.on) return []
    const now = Date.now()
    return ideasIn(memory).flatMap((item) => {
      const { idea } = item
      const ref = parseMarketRef(idea.ref)
      if (ref?.market !== market || ref.id !== pairKey) return []
      if (!isInPlay(item, now)) return []
      const labels = ideaLabels(t, idea)
      const line = (price: number, title: string): PriceLine => ({
        price,
        color: mode === 'dark' ? ASSISTANT_HUE : ASSISTANT_HUE_LIGHT,
        lineWidth: 1.5,
        lineStyle: 'dashed',
        title,
        titleChip: true,
        axisLabelVisible: true,
      })
      return [
        line(idea.wrongAt, labels.wrong),
        ...(idea.startsAt && labels.start
          ? [line(idea.startsAt.price, labels.start)]
          : []),
      ]
    })
  }, [memory, market, pairKey, mode, t])
}
