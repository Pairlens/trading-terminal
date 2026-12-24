// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { loadThemes } from '../gallery/themes.ts'
import { colour, distance, varsOn } from './css.ts'

/**
 * The `pairlens` theme is the look of the terminal with no theme on, written
 * down a second time so that it can be named, previewed and put on a single
 * element. A second copy drifts unless something holds it to the first.
 */
const TOKENS = [
  '--background',
  '--foreground',
  '--card',
  '--primary',
  '--primary-foreground',
]

const pairlens = (await loadThemes()).find((theme) => theme.id === 'pairlens')

describe('the pairlens theme is the design system', () => {
  for (const [mode, selector] of [
    ['light', ':root'],
    ['dark', '.dark'],
  ] as const) {
    test(`${mode}: same colours as tokens.css`, () => {
      const tokens = varsOn('tokens.css', selector)
      const theme = pairlens?.[mode] ?? {}
      const drifted = TOKENS.filter(
        (name) =>
          distance(colour(tokens[name], tokens), colour(theme[name], theme)) >
          0.001,
      )
      expect(drifted).toEqual([])
    })
  }
})
