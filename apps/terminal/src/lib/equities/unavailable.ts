// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { EquityFundamentalsUnavailableReason } from '@pairlens/shared/instrument-types'

import { EquityFundamentalsUnavailableError } from '@/lib/api'

/** Why a pane has nothing, when the reason is the provider and not the data. */
export type FundamentalsUnavailable = EquityFundamentalsUnavailableReason | null

export function reasonOf(error: unknown): FundamentalsUnavailable {
  if (error instanceof EquityFundamentalsUnavailableError) return error.reason
  return error ? 'upstream_error' : null
}
