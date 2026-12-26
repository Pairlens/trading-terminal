// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the assistant's model picker needs to know about a model, whoever
 * serves it. An `ai:inference` plugin answers `listModels()` with these; the
 * terminal draws the picker and sends the choice back through
 * `getLanguageModel(purpose, { model })`.
 */

/** How hard a model thinks before it answers, from least to most. */
export const AI_EFFORTS = [
  'none',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
] as const

export type AiEffort = (typeof AI_EFFORTS)[number]

/**
 * What a model is for, in a word the terminal translates. Only set it where
 * the vendor says so itself: a wrong hint is worse than none.
 */
export type AiModelHint =
  | 'most-capable'
  | 'hard-work'
  | 'everyday'
  | 'quick'
  | 'fastest'
  | 'cheapest'
  /** Not a model but a switchboard: it picks one for each question. */
  | 'router'

export type AiModel = {
  /** The id the provider's API takes. */
  id: string
  /** What people call it: "Claude Opus 5.6". */
  name: string
  /** The name without the family everyone can see from the logo: "Opus 5.6". */
  shortName?: string
  hint?: AiModelHint
  /** The effort levels it accepts, in order. Absent: it has no setting. */
  efforts?: Array<AiEffort>
  /** What the provider uses when nothing is asked for. */
  defaultEffort?: AiEffort
  /** Still served, but there is a newer one. Listed out of the way. */
  older?: boolean
  /** Seconds since 1970, for "newest first". */
  createdAt?: number
  /** US dollars per million tokens. */
  price?: { input: number; output: number }
}

/** What one request to a model took, in tokens. */
export type AiRequestUsage = {
  model: string
  /** Everything it read, the cached part included. */
  input: number
  /** The part it had seen a moment ago, at a fraction of the price. */
  cached: number
  /** The part it put away for next time. */
  cacheWrite: number
  /** Everything it wrote, its reasoning included. */
  output: number
  /** The vendor's own usage object, as it came. */
  raw?: Record<string, unknown>
}

export type AiRequestCost = {
  usd: number
  /** Worked out from published prices, not read off the vendor's bill. */
  estimated: boolean
}

export function isAiEffort(value: unknown): value is AiEffort {
  return AI_EFFORTS.includes(value as AiEffort)
}

/**
 * The offered level closest to the one wanted. A model remembers its effort by
 * name, and the next version of it may not offer that name. Halfway between
 * two, the lower one wins: it is the one that costs less.
 */
export function nearestEffort(
  wanted: AiEffort,
  offered: ReadonlyArray<AiEffort>,
): AiEffort | null {
  const target = AI_EFFORTS.indexOf(wanted)
  let best: AiEffort | null = null
  let distance = Infinity
  for (const level of AI_EFFORTS) {
    if (!offered.includes(level)) continue
    const away = Math.abs(AI_EFFORTS.indexOf(level) - target)
    if (away < distance) {
      best = level
      distance = away
    }
  }
  return best
}

/**
 * The effort a question goes out with. Null means the model has no setting
 * and nothing should be sent.
 */
export function effortFor(
  model: Pick<AiModel, 'efforts' | 'defaultEffort'>,
  wanted?: AiEffort | null,
): AiEffort | null {
  const offered = model.efforts ?? []
  if (offered.length === 0) return null
  return nearestEffort(wanted ?? model.defaultEffort ?? 'medium', offered)
}
