// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The left rail: quiet marks, and one solid block saying where you are.
 *
 * The rail is painted `--background`, the board's own ground, so it has no
 * edge and dissolves into whatever sits beside it. At rest every mark is quiet.
 * The current section is a full block of that section's own colour with an ink
 * icon on it, and the same block opens the top bar thirty pixels to the right,
 * so which page or tool you are looking at takes no reading at all.
 *
 * The hues are `--section-*` in @pairlens/design-system, out with the asset
 * class ones and theme-independent for the same reason: a theme repainting
 * them would unteach what the rail spent a session teaching. Charts is the one
 * destination with no colour of its own. It takes the class of what you are
 * trading, so the rail, the instrument's tab and the class badge agree.
 *
 * Colour is never the only signal. The current mark is also the only one on a
 * filled block, it is drawn larger and heavier, and it carries `aria-current`.
 */
import type { InstrumentClass } from '@pairlens/shared/market-ref'

import { assetClassVisual } from '@/lib/asset-class/visuals'

/** One destination: 36px, in a 60px rail. */
export const RAIL_ITEM =
  'relative flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-chip border-0 bg-transparent p-0 text-muted-foreground transition-colors outline-hidden hover:bg-card hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-[popup-open]:bg-card data-[popup-open]:text-foreground [&_svg]:size-[18px]'

/** Where you are. The fill comes from `sectionFill()`, which brings the ink. */
export const RAIL_ITEM_ON =
  'relative flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-chip border-0 p-0 outline-hidden focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-[19px] [&_svg]:stroke-[2.1]'

/** A group mark: short, centred, and the board's one line. */
export const RAIL_SEPARATOR =
  'mx-auto my-[7px] h-px w-6 shrink-0 border-0 bg-(--pane-rule)'

/**
 * Every destination that owns a colour. The classes are written out in full
 * because Tailwind reads source text: a computed `bg-(--section-${id})`
 * compiles to nothing at all.
 */
const SECTION_FILL = {
  pairs: 'bg-(--section-pairs) text-ink',
  research: 'bg-(--section-research) text-ink',
  notifications: 'bg-(--section-notifications) text-ink',
  workflows: 'bg-(--section-workflows) text-ink',
  indicators: 'bg-(--section-indicators) text-ink',
  bots: 'bg-(--section-bots) text-ink',
  accounts: 'bg-(--section-accounts) text-ink',
  plugins: 'bg-(--section-plugins) text-ink',
  workspaces: 'bg-(--section-workspaces) text-ink',
  'workspace-store': 'bg-(--section-workspace-store) text-ink',
} as const

export type ColouredSection = keyof typeof SECTION_FILL
export type RailSection = ColouredSection | 'charts'

/** The solid block for a section. Charts wears the class being traded. */
export function sectionFill(
  section: RailSection,
  tradedClass: InstrumentClass = 'spot',
): string {
  return section === 'charts'
    ? assetClassVisual(tradedClass).fill
    : SECTION_FILL[section]
}
