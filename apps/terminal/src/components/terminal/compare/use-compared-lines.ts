// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The lines of a comparison, for everything that names them: the row on the
 * chart, the tags at their ends and the blocks in the panel.
 */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import type {
  CompareEntry,
  CompareFeedState,
} from '@/hooks/use-chart-terminal-state'
import type { LineSubject } from '@/lib/compare/line-names'
import type { TokenDirectoryEntry } from '@/stores/token-directory-store'
import { useSourceNames } from '@/components/omni-search/search-sources'
import { compareSeriesId } from '@/hooks/use-chart-terminal-state'
import { useOptionalChartConfig } from '@/lib/chart-terminal-context'
import { nameLines } from '@/lib/compare/line-names'
import { splitDexPairKey, tokenTicker } from '@/lib/dex/token-label'
import { MAIN_SERIES_HUE, nextCompareHue } from '@/lib/drawing-look'
import { isDexPairKey, isPerpPairKey, normalizePairKey } from '@/lib/pairs'
import { predictionTicker } from '@/lib/predictions/event-labels'
import {
  lookupPredictionEvent,
  lookupPredictionOutcome,
  usePredictionDirectoryStore,
} from '@/stores/prediction-directory-store'
import {
  tokenDirectoryKey,
  useTokenDirectoryStore,
} from '@/stores/token-directory-store'

export type ComparedLine = CompareEntry & {
  /** Its series on the chart. */
  id: string
  color: string
  /** As short as it can be and still be told apart: "ETH", "BTC Perp". */
  name: string
  /** `main` is what the chart is of, `looked` is only pointed at. */
  kind: 'main' | 'added' | 'looked'
  /** The answer to a question, so its price is a chance. */
  chance: boolean
  state: CompareFeedState
}

const NONE: Array<ComparedLine> = []

/** Empty while nothing is compared: one line needs no name of its own. */
export function useComparedLines(): Array<ComparedLine> {
  const { t } = useTranslation()
  const config = useOptionalChartConfig()
  const venueOf = useSourceNames()
  // Both fill up while people look around, and a name may arrive after its line.
  const tokens = useTokenDirectoryStore((s) => s.entries)
  const outcomes = usePredictionDirectoryStore((s) => s.outcomes)

  const main = config?.chartSeries[0]?.id
  const market = config?.market
  const added = config?.compareSymbols
  const looked = config?.comparePreview
  const states = config?.compareStates

  return useMemo(() => {
    if (!main || !market || !added || !states) return NONE
    if (added.length === 0 && !looked) return NONE
    const lines: Array<Omit<ComparedLine, 'name' | 'chance'>> = [
      {
        id: main,
        pairKey: main,
        market,
        color: MAIN_SERIES_HUE,
        kind: 'main',
        state: 'ready',
      },
      ...added.map((entry) => {
        const id = compareSeriesId(entry)
        const state = states[id] ?? 'loading'
        return { ...entry, id, kind: 'added' as const, state }
      }),
    ]
    if (looked) {
      const id = compareSeriesId(looked)
      if (lines.every((line) => line.id !== id)) {
        const color = nextCompareHue(added.map((entry) => entry.color))
        lines.push({ ...looked, id, color, kind: 'looked', state: 'ready' })
      }
    }
    const subjects = lines.map((line) => subjectOf(line, tokens))
    const names = nameLines(subjects, { perp: t('assetClass.perp'), venueOf })
    return lines.map((line, index) => ({
      ...line,
      name: names[index],
      chance: isChance(line.pairKey),
    }))
    // `outcomes` is read through its lookups.
  }, [main, market, added, looked, states, tokens, outcomes, venueOf, t])
}

const isChance = (pairKey: string) =>
  lookupPredictionOutcome(pairKey) !== null ||
  lookupPredictionEvent(pairKey) !== null

function subjectOf(
  { pairKey, market }: CompareEntry,
  tokens: Record<string, TokenDirectoryEntry>,
): LineSubject {
  const perp = isPerpPairKey(pairKey)
  const outcome = lookupPredictionOutcome(pairKey)
  if (outcome) {
    const { subject, outcome: side } = predictionTicker(outcome, pairKey)
    // Yes is what a chance is of, unless somebody says otherwise.
    const label = /^yes$/i.test(side) || !side ? subject : `${subject} ${side}`
    return { pairKey, market, perp: false, label }
  }
  const event = lookupPredictionEvent(pairKey)
  if (event?.title) return { pairKey, market, perp: false, label: event.title }
  if (isDexPairKey(pairKey)) {
    const [address] = splitDexPairKey(normalizePairKey(pairKey))
    const known = tokens[tokenDirectoryKey(market, address)] ?? null
    return {
      pairKey,
      market,
      perp: false,
      label: tokenTicker(address, known).label,
    }
  }
  return { pairKey, market, perp }
}
