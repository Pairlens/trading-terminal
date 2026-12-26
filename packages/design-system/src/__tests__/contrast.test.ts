// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Everything written in a colour of this package can be read, in every look the
 * terminal has: the default plus the 18 bundled themes, in dark and in light.
 *
 * The themes set the raw colours, and many of their greys and reds miss 4.5:1
 * on their own cards. The derived tokens (--quiet, --up-text, --well ...) exist
 * to repair that without editing a theme, so a theme added tomorrow gets it too.
 */
import { describe, expect, test } from 'bun:test'

import { INSTRUMENT_CLASSES } from '@pairlens/shared/market-ref'
import { FIELDS } from '../classes.ts'
import { loadThemes } from '../gallery/themes.ts'
import { colour, contrast, distance, varsOn } from './css.ts'
import type { Vars } from './css.ts'

const AA = 4.5

const root = varsOn('tokens.css', ':root')
const dark = varsOn('tokens.css', '.dark')
const themes = await loadThemes()

const looks: Array<{ name: string; vars: Vars }> = [
  { id: 'default', light: {}, dark: {} },
  ...themes,
].flatMap((theme) => [
  { name: `${theme.id}, light`, vars: { ...root, ...theme.light } },
  {
    name: `${theme.id}, dark`,
    vars: { ...root, ...theme.light, ...dark, ...theme.dark },
  },
])

const ratio = (vars: Vars, text: string, ground: string) =>
  contrast(colour(`var(${text})`, vars), colour(`var(${ground})`, vars))

test('the looks are the default and every bundled theme', () => {
  expect(looks).toHaveLength(2 * 19)
})

describe('text on a pane, on the ground and in a well', () => {
  const words = [
    '--foreground',
    '--quiet',
    '--up-text',
    '--down-text',
    ...INSTRUMENT_CLASSES.map((asset) => `--asset-${asset}-text`),
  ]
  for (const { name, vars } of looks) {
    test(name, () => {
      const failures = words.flatMap((word) =>
        ['--background', '--card', '--well']
          .map((ground) => ({ word, ground, at: ratio(vars, word, ground) }))
          .filter(({ at }) => at < AA)
          .map(({ word: text, ground, at }) => `${text} on ${ground}: ${at}`),
      )
      expect(failures).toEqual([])
    })
  }
})

describe('solid fills', () => {
  for (const { name, vars } of looks) {
    test(name, () => {
      expect(ratio(vars, '--money-ink', '--up-fill')).toBeGreaterThan(AA)
      expect(ratio(vars, '--money-ink', '--down-fill')).toBeGreaterThan(AA)
      expect(ratio(vars, '--solid-foreground', '--solid')).toBeGreaterThan(AA)
      expect(ratio(vars, '--foreground', '--raised')).toBeGreaterThan(AA)
      expect(ratio(vars, '--foreground', '--float')).toBeGreaterThan(AA)
      expect(ratio(vars, '--foreground', '--key')).toBeGreaterThan(AA)
      expect(ratio(vars, '--primary-foreground', '--primary')).toBeGreaterThan(
        AA,
      )
      expect(
        ratio(vars, '--asset-nft-foreground', '--asset-nft'),
      ).toBeGreaterThan(AA)
    })
  }
})

describe('surfaces that have to be told apart', () => {
  // In 15 of the 18 dark themes --muted is nearly the same colour as --card.
  for (const { name, vars } of looks) {
    test(name, () => {
      const card = colour('var(--card)', vars)
      const well = colour('var(--well)', vars)
      const raised = colour('var(--raised)', vars)
      expect(distance(card, well)).toBeGreaterThan(2.5)
      expect(distance(well, raised)).toBeGreaterThan(2.5)
    })
  }
})

describe('the brand colours, which no theme may touch', () => {
  test('ink on every field', () => {
    for (const field of FIELDS) {
      expect(ratio(root, '--ink', `--field-${field}`)).toBeGreaterThan(AA)
    }
  })

  test('ink on the page that is open, on the rail', () => {
    const sections = Object.keys(root).filter((name) =>
      name.startsWith('--section-'),
    )
    expect(sections.length).toBe(10)
    for (const section of sections) {
      expect(ratio(root, '--ink', section)).toBeGreaterThan(AA)
    }
  })

  test('the words of the cream section and the receipt', () => {
    expect(ratio(root, '--white', '--iris-deep')).toBeGreaterThan(AA)
    expect(ratio(root, '--cream-muted', '--cream')).toBeGreaterThan(AA)
    expect(ratio(root, '--cream-muted', '--paper')).toBeGreaterThan(AA)
  })

  test('the GitHub link at night', () => {
    expect(ratio(root, '--white', '--night')).toBeGreaterThan(AA)
    expect(ratio(root, '--field-gold', '--night')).toBeGreaterThan(AA)
  })

  test('the tints of a code block', () => {
    for (const tint of ['text', 'quiet', 'key', 'string', 'number']) {
      expect(ratio(root, `--code-${tint}`, '--code-ground')).toBeGreaterThan(AA)
    }
  })

  test('are not set by any bundled theme', () => {
    const brand = Object.keys(root).filter((name) =>
      /^--(field|ink|white|cream|paper|iris-deep|night|code|asset|section|solid)/.test(
        name,
      ),
    )
    for (const theme of themes) {
      const set = Object.keys({ ...theme.light, ...theme.dark })
      expect(set.filter((name) => brand.includes(name))).toEqual([])
    }
  })
})
