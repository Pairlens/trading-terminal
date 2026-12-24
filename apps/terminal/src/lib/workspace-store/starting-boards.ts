// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Which ready-made boards somebody is offered as a start for their own.
 *
 * The store has forty. Here there is room for a few, so they are the ones for
 * what is being traded right now, they fit the window, and no two are for the
 * same kind of trader: the point is to see how different a board can be.
 */
import { normalizeInstrumentClass } from '@pairlens/shared/market-ref'

import { templateServesClass } from './catalog'
import type { InstrumentClass } from '@pairlens/shared/market-ref'
import type { ScreenSize, WorkspaceTemplate } from './types'

/** The window's own size, in the words the store files its boards under. */
export function screenSizeOf(width: number): ScreenSize {
  return width < 1280 ? 'compact' : width < 2200 ? 'standard' : 'wide'
}

export function startingBoards(
  templates: ReadonlyArray<WorkspaceTemplate>,
  cls: InstrumentClass,
  windowWidth: number,
  count = 4,
): Array<WorkspaceTemplate> {
  const screen = screenSizeOf(windowWidth)
  const rank = (template: WorkspaceTemplate): number => {
    const ofClass = template.facets.assetClasses.some(
      (a) => normalizeInstrumentClass(a) === cls,
    )
    return (
      (ofClass ? 4 : templateServesClass(template, cls) ? 2 : 0) +
      (template.facets.screenSizes.includes(screen) ? 1 : 0) +
      (template.featured ? 0.5 : 0)
    )
  }
  const ranked = templates
    // Somebody else's board comes with its own questions (who made it, what it
    // needs), and those are answered in the store.
    .filter((template) => !template.community)
    .map((template) => ({ template, rank: rank(template) }))
    .sort((a, b) => b.rank - a.rank)

  const picked: Array<WorkspaceTemplate> = []
  const traders = new Set<string | undefined>()
  for (const { template, rank: worth } of ranked) {
    if (picked.length === count || worth < 2) break
    const trader = template.facets.traderTypes.at(0)
    if (traders.has(trader)) continue
    traders.add(trader)
    picked.push(template)
  }
  for (const { template } of ranked) {
    if (picked.length === count) break
    if (!picked.includes(template)) picked.push(template)
  }
  return picked
}
