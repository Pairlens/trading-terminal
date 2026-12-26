// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { loadThemes } from '../gallery/themes.ts'
import { colour, distance, varsOn } from './css.ts'

/**
 * The `pairlens` theme is the look of the terminal with no theme on, written
 * down a second time so that it can be named, previewed and put on a single
 * element. A second copy drifts unless something holds it to the first.
 *
 * The first is two files that never set the same name: `tokens.css` here, and
 * `@pairlens/ui`'s stylesheet for the names only shadcn components ask for.
 */
const SHADCN = '../../../ui/src/styles.css'

const pairlens = (await loadThemes()).find((theme) => theme.id === 'pairlens')

describe('the pairlens theme is the design system', () => {
  for (const [mode, selector] of [
    ['light', ':root'],
    ['dark', '.dark'],
  ] as const) {
    const tokens = varsOn('tokens.css', selector)
    const shadcn = varsOn(SHADCN, selector)

    test(`${mode}: the same colours as the stylesheets`, () => {
      const vars = { ...shadcn, ...tokens }
      const theme = pairlens?.[mode] ?? {}
      const colours = Object.keys(theme).filter((name) => name !== '--radius')
      expect(colours.length).toBeGreaterThan(20)
      const drifted = colours.filter(
        (name) =>
          distance(colour(vars[name], vars), colour(theme[name], theme)) >
          0.001,
      )
      expect(drifted).toEqual([])
    })

    test(`${mode}: no name is set in both files`, () => {
      expect(Object.keys(shadcn).filter((name) => name in tokens)).toEqual([])
    })
  }
})
