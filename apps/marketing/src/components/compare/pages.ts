// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { ALTRADY } from './altrady'
import { AXIOM } from './axiom'
import { GOCHARTING } from './gocharting'
import { TEALSTREET } from './tealstreet'
import { TRADINGVIEW } from './tradingview'
import { TRADOOR } from './tradoor'
import type { Comparison } from './page'

/** Every page under /compare, in the order /compare lists them. */
export const COMPARISONS: ReadonlyArray<Comparison> = [
  TRADINGVIEW,
  TEALSTREET,
  ALTRADY,
  AXIOM,
  GOCHARTING,
  TRADOOR,
]
