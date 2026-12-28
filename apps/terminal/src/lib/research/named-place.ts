// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a model means by BTC-USDT, AAPL or jupiter:address-USDC, and what
 * people call it.
 *
 * A pair says what it is, so where it trades is found out. A token on a chain,
 * the outcome of an event and a collection do not, so those come with the name
 * of their exchange in front.
 */
import { marketServesClass } from '@pairlens/shared/market-ref'
import { companyName } from './companies'
import { buildReadingTools, identify, readWith } from './evidence'
import { coinName } from './names'
import { baseOf, findSubject } from './subject'
import type { AssistantDeps } from '@/lib/assistant-core/tool-deps'
import type { ResearchSubject } from './subject'
import { normalizePair } from '@/lib/copilot/tool-deps'
import { venuesHere } from '@/lib/copilot/read-target'
import { pairAt } from '@/lib/market-ref/where-it-trades'
import { isNftPairKey } from '@/lib/pairs'
import { activeMarket } from '@/lib/switch-market'

/** What trades under a pair or a ticker, so that `pairAt` knows it. */
const LISTS_PAIRS = ['spot', 'perp', 'stocks'] as const

/** Null when nothing connected here trades it. */
export function placeNamed(
  deps: AssistantDeps,
  written: string,
  /** The exchange of what the report is about. */
  near?: string,
): ResearchSubject | null {
  const venues = venuesHere(deps)
  const at = written.indexOf(':')
  const said = venues.find(
    ({ value }) => value === written.slice(0, at).trim().toLowerCase(),
  )
  if (said) {
    const pair = written.slice(at + 1).trim()
    const collection =
      isNftPairKey(pair) && marketServesClass(said.assetClasses, 'nft')
    return findSubject(deps, {
      market: said.value,
      pair,
      assetClass: collection ? 'nft' : undefined,
    })
  }
  const place = pairAt(normalizePair(written), {
    markets: venues,
    inUse: [near, activeMarket()],
  })
  if (place) return findSubject(deps, place)
  // Under a report about a token, another one of its chain is just an address.
  const beside = venues.find(({ value }) => value === near)
  return beside &&
    !LISTS_PAIRS.some((cls) => marketServesClass(beside.assetClasses, cls))
    ? findSubject(deps, { market: near, pair: written })
    : null
}

/** Bitcoin or Apple. Null for what only its exchange has a name for. */
export function commonName(subject: ResearchSubject): string | null {
  const { cls, id } = subject
  if (cls === 'stocks') return companyName(id) ?? id
  if (cls !== 'spot' && cls !== 'perp') return null
  const base = baseOf(subject)
  return coinName(base) ?? base
}

export async function nameOf(
  deps: AssistantDeps,
  subject: ResearchSubject,
): Promise<string> {
  const known = commonName(subject)
  if (known) return known
  const tools = buildReadingTools(deps)
  const { name } = await identify(deps, subject, (read) =>
    readWith(tools, read),
  )
  return name ?? subject.id
}
