// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// ── "What the user is looking at" ────────────────────────────────────
//
// Every mounted surface describes itself; this folds those descriptions
// into the block the assistant reads in front of each question. Ordering
// is the registry's ranking, so the surface the user is working in is
// the first thing the model sees.

import { parseMarketRef } from '@pairlens/shared/market-ref'

import type { MarketRef } from '@pairlens/shared/market-ref'
import type { AssistantSurfaceRegistry } from './surface-registry'

/** Keeps a runaway surface from crowding out the conversation. */
const MAX_DETAIL_CHARS = 1200
const MAX_SURFACES = 8

/** The instrument in the address, which every instrument page has. */
export function refOnScreen({
  registry,
}: {
  registry: AssistantSurfaceRegistry
}): MarketRef | null {
  for (const { surfaceId, detail } of registry.getContexts()) {
    if (surfaceId !== 'route' || !detail) continue
    const { assetClass, venue, instrument } = detail
    if (typeof venue !== 'string' || typeof instrument !== 'string') continue
    return parseMarketRef(`${String(assetClass)}:${venue}:${instrument}`)
  }
  return null
}

function renderDetail(detail: Record<string, unknown>): string | null {
  let json: string
  try {
    json = JSON.stringify(detail)
  } catch {
    return null
  }
  if (json === '{}') return null
  return json.length > MAX_DETAIL_CHARS
    ? `${json.slice(0, MAX_DETAIL_CHARS)}… (truncated)`
    : json
}

/**
 * The screen block of the turn. Returns null when nothing is
 * mounted that has anything to say, so the turn can omit the section
 * entirely rather than assert an empty screen.
 */
export function buildScreenContextBlock(
  registry: AssistantSurfaceRegistry,
): string | null {
  const contexts = registry.getContexts().slice(0, MAX_SURFACES)
  if (contexts.length === 0) return null

  const lines: Array<string> = []
  for (const context of contexts) {
    const detail = context.detail ? renderDetail(context.detail) : null
    lines.push(
      detail ? `- ${context.summary}\n  ${detail}` : `- ${context.summary}`,
    )
  }

  return [
    'What the user is looking at right now (most relevant first):',
    ...lines,
  ].join('\n')
}

/**
 * The action catalogue of the turn. The model already gets the tool
 * schemas; this tells it which of them belong to the screen, which is
 * what stops it asking the user to navigate somewhere it can simply act.
 * Only what it can see the schema of: `offered` leaves out closed sets.
 */
export function buildSurfaceActionBlock(
  registry: AssistantSurfaceRegistry,
  offered: (toolName: string) => boolean,
): string | null {
  const actions = registry.getActions().filter(({ name }) => offered(name))
  if (actions.length === 0) return null
  return [
    'Actions the current screen is offering (call them directly, do not ask the user to do it by hand):',
    actions.map((action) => action.name).join(', '),
  ].join('\n')
}
