// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Picks: a row of small choices where one of them is on.
 *
 * Timeframes, chart type, the tabs of a stacked cell, order type. The one that
 * is on is a raised step and full-strength text, never a colour: colour on a
 * board means money or an asset class, and "15m" is neither.
 */

/** 28px, for a row inside a column. */
export const PICK =
  'inline-flex h-7 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-pick px-2.5 text-[13px] font-medium whitespace-nowrap text-muted-foreground transition-colors select-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden disabled:pointer-events-none disabled:opacity-50 aria-expanded:bg-raised aria-expanded:text-foreground'

/** On. Appended to `PICK`. */
export const PICK_ON = 'bg-raised text-foreground'

/** The same row's icon-only member. */
export const PICK_ICON = `${PICK} px-[7px] [&_svg]:size-4`
