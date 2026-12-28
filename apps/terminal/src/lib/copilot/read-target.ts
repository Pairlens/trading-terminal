// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Which exchange a read goes to when nobody names one.
 *
 * `resolveTarget` takes the one on screen. That is right for everything that
 * trades there, and it asks a stock broker for the price of bitcoin when an
 * Apple chart or a report about Apple is what somebody has open. For a read
 * the pair says what kind of thing it is, and an exchange that has it answers.
 *
 * Only for reads. An order that names no exchange stays where the user is.
 */
import { venueAccess } from '@pairlens/plugins/venue-access'
import { normalizePair, resolveTarget } from './tool-deps'
import type { CopilotToolDeps, MarketInfo } from './tool-deps'
import type { MarketOption } from '@/hooks/use-available-markets'
import { pairAt } from '@/lib/market-ref/where-it-trades'
import { getCountrySetting } from '@/lib/region-settings'
import { activeMarket } from '@/lib/switch-market'

const optionOf = ({
  marketId,
  displayName,
  assetClasses,
  desktopOnly,
}: MarketInfo): MarketOption => ({
  value: marketId,
  label: displayName ?? marketId,
  assetClasses: (assetClasses ?? []) as MarketOption['assetClasses'],
  desktopOnly: desktopOnly ?? false,
  credentialedMarketData: false,
})

/**
 * The exchanges that answer here, the way a picker knows them. One that turns
 * this country away is not one of them.
 */
export const venuesHere = ({
  getMarketData,
}: Pick<CopilotToolDeps, 'getMarketData'>): Array<MarketOption> =>
  (getMarketData()?.availableMarkets ?? [])
    .map(optionOf)
    .filter(
      ({ value }) => venueAccess(value, getCountrySetting()).kind !== 'refused',
    )

export function readTarget(
  deps: CopilotToolDeps,
  args: Parameters<typeof resolveTarget>[1],
): ReturnType<typeof resolveTarget> {
  const target = resolveTarget(deps, args)
  const { market, pair } = deps.getContextInfo()
  const onScreen = market && pair && normalizePair(pair) === target.pair
  if (args.market || onScreen) return target
  const at = pairAt(target.pair, {
    markets: venuesHere(deps),
    inUse: [market, activeMarket()],
  })
  return { ...target, ...at }
}
