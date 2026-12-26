// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Dress one element in a theme, and leave the page alone.
 *
 * The design tokens are derived again on every `.dark` and `.light`, so an
 * element with that class and a theme's variables on it gets the whole look:
 * wells, raised steps, readable gains and losses. The theme the terminal is
 * wearing matches `.dark` too, so nothing may be left for it to fill in: what a
 * theme does not say comes from Pairlens' own, and `--up` and `--down` go back
 * to being read from the theme's chart colours.
 */
import type { CSSProperties } from 'react'
import type { ThemeDefinition } from '@pairlens/plugins/themes'

export function themeScope(
  theme: ThemeDefinition,
  house: ThemeDefinition | undefined,
  mode: 'light' | 'dark',
): { className: string; style: CSSProperties } {
  return {
    className: mode,
    style: {
      ...house?.[mode],
      '--up': 'var(--chart-2)',
      '--down': 'var(--destructive)',
      ...theme[mode],
    } as CSSProperties,
  }
}
