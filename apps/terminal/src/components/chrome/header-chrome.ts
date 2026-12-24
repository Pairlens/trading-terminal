// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The top bar's vocabulary: tabs on the left, chips on the right, no lines.
 *
 * The left end says where you are, as a solid block of colour with ink on it
 * (`HEADER_TAB_ON`): the instrument you are trading in its asset class's
 * colour, the Discovery section in the same, a page in its own. It is one of
 * the three loud things on a board, together with the price and the button
 * that spends money, so nothing else up here is allowed a colour.
 *
 * The right end holds the controls. Each one is a `--card` chip, the surface a
 * column is painted with, and it draws no border. There is no separator in
 * this file on purpose: a bar this dense turns into a row of boxes the moment
 * you start ruling it. What separates the bar from the board is the ground
 * showing above the first column.
 */

/**
 * The bar: 50px, with 10px of air at its right end and none at its left. The
 * first tab starts on the pixel the first column starts on, straight after the
 * rail.
 */
export const HEADER_BAR =
  'flex h-[50px] shrink-0 items-center gap-2 overflow-hidden pr-2.5'

/** Controls that belong together. */
export const HEADER_GROUP = 'flex min-w-0 shrink items-center gap-1'

/**
 * The controls on the right. They keep their width and the tabs scroll: chips
 * in a group that could shrink slid under the next one in a narrow window.
 */
export const HEADER_ACTIONS = 'flex shrink-0 items-center gap-1'

/** A control on the bar. */
export const HEADER_CHIP =
  'inline-flex h-8 shrink-0 cursor-pointer items-center gap-2 rounded-chip border-0 bg-card px-[11px] text-[13px] font-medium whitespace-nowrap text-foreground shadow-none transition-colors hover:bg-raised focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden data-[popup-open]:bg-raised'

/** The same chip, for a control that names something secondary. */
export const HEADER_CHIP_MUTED = `${HEADER_CHIP} text-muted-foreground hover:text-foreground`

/** A bare icon control: no fill until you reach for it. */
export const HEADER_ICON =
  'inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-chip border-0 bg-transparent p-0 text-muted-foreground shadow-none transition-colors hover:bg-card hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden data-[popup-open]:bg-card'

/** A tab that is not open: quiet, with its class icon as the only colour. */
export const HEADER_TAB =
  'inline-flex h-8 min-w-0 shrink-0 cursor-pointer items-center gap-2 rounded-chip border-0 bg-transparent pr-3 pl-2.5 text-[13px] font-medium whitespace-nowrap text-muted-foreground shadow-none transition-colors outline-hidden hover:bg-card hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring'

/**
 * The open one. The caller adds the fill (an asset class's `visual.fill`, or
 * `sectionFill()` for a page), which brings its own ink.
 */
export const HEADER_TAB_ON =
  'inline-flex h-8 min-w-0 shrink-0 items-center gap-2 rounded-chip border-0 pr-3 pl-2.5 text-[13px] leading-none font-semibold whitespace-nowrap shadow-none outline-hidden focus-visible:ring-2 focus-visible:ring-ring'
