// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useMemo } from 'react'
import { useRouterState } from '@tanstack/react-router'
import {
  isSolanaAddress,
  isTokenAddress,
  parseMarketRefPath,
} from '@pairlens/shared/market-ref'
import type { InstrumentClass } from '@pairlens/shared/market-ref'

import type { Subject } from '@/lib/web-panel/subject'
import { useTopCoinsSnapshot } from '@/hooks/use-top-coins-snapshot'
import { useInstrumentName } from '@/lib/assistant-core/use-looking-at'
import {
  useOptionalWorkspaceVariables,
  useWorkspaceVarValue,
} from '@/lib/layout/workspace-variables-context'
import { useActivePair } from '@/lib/active-pair-context'
import { classFromSymbolShape } from '@/lib/market-ref/entry'
import { subjectOf } from '@/lib/web-panel/subject'
import { usePredictionPin } from '@/stores/prediction-directory-store'
import { useDisplayTokenByAddress } from '@/stores/token-directory-store'

export type PanelPair = { pairKey: string; market: string }

export function isPanelPair(value: unknown): value is PanelPair {
  const pair = value as Partial<PanelPair> | null | undefined
  return (
    typeof pair?.pairKey === 'string' &&
    pair.pairKey !== '' &&
    typeof pair.market === 'string'
  )
}

/** The pair a board is about: on one of your own, the first it has. */
export function useBoardPair(): PanelPair | null {
  const { activePair } = useActivePair()
  const variables = useOptionalWorkspaceVariables()
  const first = useWorkspaceVarValue(
    variables?.variables.find((variable) => variable.type === 'pair')?.name,
  )
  return isPanelPair(first) ? first : activePair
}

/** The class of a pair a panel holds, which is only its key and its market. */
export function usePairClass(pair: PanelPair | null): InstrumentClass {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const pinned = usePredictionPin(pair?.pairKey ?? '')
  if (!pair) return 'spot'
  // The page knows, when it is about this very pair.
  const page = parseMarketRefPath(pathname)
  if (page?.id === pair.pairKey) return page.cls
  if (pinned) return 'prediction'
  const base = pair.pairKey.split('-')[0] ?? ''
  if (isTokenAddress(base)) {
    // Launchpads put their own name at the end of the addresses they hand out.
    return isSolanaAddress(base) && /(pump|bonk)$/.test(base)
      ? 'memecoin'
      : 'dex'
  }
  return classFromSymbolShape(pair.pairKey)
}

/** What a panel's page can be about, or nothing on a board without a pair. */
export function useSubject(pair: PanelPair | null): Subject | null {
  const pairKey = pair?.pairKey ?? ''
  const market = pair?.market ?? ''
  const cls = usePairClass(pair)
  const { name } = useInstrumentName(pairKey, market)
  const base = pairKey.split('-')[0] ?? ''
  const token = useDisplayTokenByAddress(
    isTokenAddress(base) ? base : undefined,
    market,
  )
  const coins = useTopCoinsSnapshot()
  const fullName =
    token?.name ??
    (cls === 'spot' || cls === 'perp'
      ? coins.get(base.toUpperCase())?.name
      : undefined)

  return useMemo(
    () =>
      pairKey
        ? subjectOf({ pairKey, market, cls, shownAs: name, fullName })
        : null,
    [pairKey, market, cls, name, fullName],
  )
}
