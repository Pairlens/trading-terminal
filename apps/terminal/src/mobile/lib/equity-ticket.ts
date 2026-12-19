// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { MobileOrderType } from './order-draft-store'
import type { SessionPhase } from '@/lib/equities/session'

/** A disabled query can still return a cached stock session on another venue. */
export function equityTicketPolicy({
  isEquities,
  sessionPhase,
  orderType,
  extendedHoursChoice,
}: {
  isEquities: boolean
  sessionPhase: SessionPhase | null
  orderType: MobileOrderType
  extendedHoursChoice: boolean | null
}) {
  const outsideRegularHours =
    isEquities && sessionPhase !== null && sessionPhase !== 'rth'
  const extendedHoursEligible = isEquities && orderType === 'limit'
  // Only an explicit choice survives a phase change. A pre-market default
  // should not turn into a standing instruction once the session ends.
  const extendedHours =
    extendedHoursEligible &&
    (extendedHoursChoice ?? (sessionPhase === 'pre' || sessionPhase === 'post'))

  return {
    outsideRegularHours,
    needsLimit: outsideRegularHours && orderType !== 'limit',
    extendedHoursEligible,
    extendedHours,
  }
}
