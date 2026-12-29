// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { MAIN_SERIES_HUE } from '@/lib/drawing-look'

/** Ink on a line's colour, in every theme. The canvas cannot read a token. */
export const INK_ON_LINE = '#14110d'

/**
 * What the chart's palette gives up while pairs are compared.
 *
 * There are no candles then, only lines, and the tag on the axis is the end of
 * the first one. Green for a last candle that went up, it said "-0.36%" in the
 * colour of a gain.
 */
export const COMPARED_PALETTE = {
  upCandle: MAIN_SERIES_HUE,
  downCandle: MAIN_SERIES_HUE,
  axisLabelText: INK_ON_LINE,
}
