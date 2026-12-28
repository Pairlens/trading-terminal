// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useEffect } from 'react'

import type { PredictionVenueResult } from './use-prediction-events'
import { silentVenues } from '@/lib/predictions/silent-venues'

/**
 * For a screen that shows the events of every venue: says it when one of them
 * did not answer. Several panels of a board call this over the same answer and
 * it is still said once.
 *
 * Only where somebody is looking. What is fetched ahead of time, or drawn on a
 * tab behind another one, keeps quiet. Leave a search out (pass undefined): a
 * search that fails says so where it was typed.
 */
export function useSilentVenueMessage(
  results: Array<PredictionVenueResult> | undefined,
): void {
  useEffect(() => {
    if (results) silentVenues.hear(results)
  }, [results])
}
