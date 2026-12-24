// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The one way to link at a chart.
 *
 * Spread into a `<Link>` or handed to `navigate`, so every call site produces
 * the same typed three-segment target and none of them hand-builds a path:
 *
 *   <Link {...chartLinkProps(ref)}>…</Link>
 *   void navigate(chartLinkProps(ref))
 */
import type { InstrumentRef, MarketRef } from '@pairlens/shared/market-ref'

export function chartLinkProps(ref: MarketRef) {
  return {
    to: '/$cls/$market/$id' as const,
    params: { cls: ref.cls, market: ref.market, id: ref.id },
  }
}

/**
 * Where a stored recent points.
 *
 * Deliberately hook-free: the shell that draws the rail RENDERS
 * `MarketDataProvider`, so it sits above its own context and cannot call the
 * resolver. A qualified entry already names its venue and goes straight there;
 * a legacy bare symbol goes through `/pair/$pair`, which is the resolver route
 * and exists for exactly this.
 */
export function chartTargetFor(inst: InstrumentRef) {
  return inst.market
    ? chartLinkProps({ cls: inst.cls, market: inst.market, id: inst.id })
    : ({ to: '/pair/$pair', params: { pair: inst.id } } as const)
}
