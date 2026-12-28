// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useLatencyProbe } from '@/hooks/use-latency-probe'
import { useVenueLatency } from '@/hooks/use-venue-latency'

/**
 * Keeps the round trip in the connection signal measured while a chart is on
 * the board. Draws nothing: a component of its own, so a new sample does not
 * render the header around it.
 */
export function LatencyProbe({
  market,
  pairKey,
}: {
  market: string
  /** Active pair, so the probe can join the tape the panes already share. */
  pairKey: string
}) {
  const latency = useVenueLatency(market)
  useLatencyProbe(market, pairKey, latency?.source === 'roundtrip')
  return null
}
