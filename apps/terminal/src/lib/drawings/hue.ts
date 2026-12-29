// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The colour of a drawing for what is written about it beside the chart: its
 * row, its bar, the words at the pointer. `drawings.css` reads the three.
 */
import { DRAWING_CREAM } from '@/lib/drawing-look'

/** The two ends of the scale. Which one can be seen is up to the theme. */
const COLOURLESS = new Set([DRAWING_CREAM, '#14110d', '#ffffff', '#000000'])

export type HueVars = Record<`--${string}`, string>

export function hueVars(color: string): HueVars {
  if (COLOURLESS.has(color.toLowerCase())) {
    return {
      '--draw': 'var(--solid)',
      '--draw-ink': 'var(--solid-foreground)',
      '--draw-text': 'var(--foreground)',
    }
  }
  return { '--draw': color, '--draw-ink': 'var(--ink)' }
}
