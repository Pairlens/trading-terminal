// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * How far a report goes, from how hard its AI was told to think.
 *
 * One choice instead of two. Whoever turns the effort up wants a better
 * report, and a better report is one that read more, so the effort also
 * decides how many searches and pages the researcher gets. The minutes are
 * what the page says before it starts, so they have to match what is allowed
 * here: change one and look at the other.
 */
import { readsPricesOnly } from './ask'
import type { AiEffort } from '@pairlens/shared/ai-models'
import type { ResearchAsk } from './ask'

export type ResearchDepth = {
  /** Turns the researcher has to follow things up. */
  steps: number
  searches: number
  pages: number
  /** Past this the report is written with what there is. */
  roundMs: number
  /** About how long all of it takes, in minutes. */
  minutes: number
  /** Another reading of the finished report, against what it was made of. */
  checks: boolean
}

const minute = 60_000

const QUICK: ResearchDepth = {
  steps: 4,
  searches: 3,
  pages: 3,
  roundMs: 1.2 * minute,
  minutes: 2,
  checks: false,
}
const USUAL: ResearchDepth = {
  steps: 6,
  searches: 5,
  pages: 5,
  roundMs: 2.5 * minute,
  minutes: 4,
  checks: false,
}

const DEPTHS: Record<AiEffort, ResearchDepth> = {
  none: QUICK,
  minimal: QUICK,
  low: QUICK,
  medium: USUAL,
  high: {
    steps: 9,
    searches: 9,
    pages: 9,
    roundMs: 5 * minute,
    minutes: 7,
    checks: false,
  },
  xhigh: {
    steps: 14,
    searches: 14,
    pages: 14,
    roundMs: 8 * minute,
    minutes: 12,
    checks: true,
  },
  max: {
    steps: 22,
    searches: 22,
    pages: 22,
    roundMs: 13 * minute,
    minutes: 20,
    checks: true,
  },
}

/** Without a web to read there is only the thinking, and that is quicker. */
const PRICES_ONLY = 0.3

/** A model without the setting gets what most questions need. */
export function depthOf(
  effort: AiEffort | null | undefined,
  ask?: ResearchAsk,
): ResearchDepth {
  const depth = effort ? DEPTHS[effort] : USUAL
  if (!ask || !readsPricesOnly(ask)) return depth
  return {
    ...depth,
    minutes: Math.max(1, Math.round(depth.minutes * PRICES_ONLY)),
  }
}
