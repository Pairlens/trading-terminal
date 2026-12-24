// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A theme sets values, and a value stays a value.
 *
 * Two sides to hold: every bundled theme, and the community one the repository
 * ships as a reference, has to come out exactly as it went in, and anything
 * that is not a plain CSS value has to be left out.
 */
import { afterAll, afterEach, describe, expect, it, spyOn } from 'bun:test'
import * as themeExports from '@pairlens/plugins/themes'

import { createPlugin as createAurora } from '../../../../../registry/community/pairlens-aurora-theme/src/index'
import { applyTheme } from '../apply-theme'
import { cleanTheme, cleanVariables, isThemeValue } from '../clean-theme'

import type { ThemeDefinition } from '@pairlens/plugins/themes'

type ThemePlugin = { execute: (request: never) => Promise<unknown> }

async function themeOf(create: unknown): Promise<ThemeDefinition> {
  const plugin = (create as () => ThemePlugin)()
  const request = { capability: 'theme:override', params: {}, context: {} }
  return (await plugin.execute(request as never)) as ThemeDefinition
}

const bundled = Object.entries(themeExports).filter(([name]) =>
  name.startsWith('create'),
)

describe('themes that ship with the terminal', () => {
  it('covers all of them', () => {
    expect(bundled.length).toBe(18)
  })

  it.each([...bundled, ['the Aurora reference theme', createAurora]])(
    '%s comes out as it went in',
    async (_, create) => {
      const theme = await themeOf(create)
      const clean = cleanTheme(theme.id, theme)
      expect(clean?.light).toEqual(theme.light)
      expect(clean?.dark).toEqual(theme.dark)
      expect(clean?.chart).toEqual(theme.chart)
      expect(clean?.chartLight).toEqual(theme.chartLight)
    },
  )
})

describe('isThemeValue', () => {
  it.each([
    '#0f0d0b',
    'transparent',
    '0.625rem',
    '0',
    'oklch(0.72 0.12 200 / 40%)',
    'rgba(26, 22, 18, 0.92)',
    'color-mix(in oklch, var(--primary) 14%, transparent)',
    'calc((var(--radius) + 2px) * 2)',
    '0 1px 2px rgb(0 0 0 / 0.2), 0 0 0 1px var(--border)',
    "'JetBrains Mono Variable', ui-monospace, monospace",
    '"Hanken Grotesk", sans-serif',
    "'ヒラギノ角ゴ ProN', sans-serif",
  ])('takes %s', (value) => {
    expect(isThemeValue(value)).toBe(true)
  })

  it.each<[string, unknown]>([
    ['an empty value', '  '],
    ['a number', 4],
    ['an object', { value: 'red' }],
    ['a second declaration', 'red; color: blue'],
    ['a block', 'red } .x { color: blue'],
    ['a file', 'url(paper.png)'],
    ['a file in capitals', 'URL(paper.png)'],
    ['a nested file', 'color-mix(in srgb, url(paper.png), red)'],
    ['an image set', "image-set('paper.png' 1x)"],
    ['an escape', 'u\\72l(paper.png)'],
    ['a comment', 'red /* blue'],
    ['markup', '</style>'],
    ['a line break', 'red\nblue'],
    ['an open quote', "'JetBrains Mono, monospace"],
    ['an open bracket', 'rgb(0 0 0'],
    ['a bracket too many', 'red)'],
    ['something endless', 'a'.repeat(201)],
  ])('refuses %s', (_, value) => {
    expect(isThemeValue(value)).toBe(false)
  })
})

describe('cleanVariables', () => {
  it('keeps custom properties and nothing else', () => {
    const dropped: Array<string> = []
    const kept = cleanVariables(
      {
        '--card': '#111111',
        '--font-sans': 'serif',
        color: 'red',
        backgroundImage: 'none',
        '--x: red; --y': 'blue',
        '--border': 'url(paper.png)',
      },
      (name) => dropped.push(name),
    )
    expect(kept).toEqual({ '--card': '#111111', '--font-sans': 'serif' })
    expect(dropped).toEqual([
      'color',
      'backgroundImage',
      '--x: red; --y',
      '--border',
    ])
  })
})

describe('cleanTheme', () => {
  const warn = spyOn(console, 'warn').mockImplementation(() => {})
  afterEach(() => warn.mockClear())
  afterAll(() => warn.mockRestore())

  it('is null when the plugin did not answer with a theme', () => {
    for (const answer of [null, undefined, 'dark', 4, []]) {
      expect(cleanTheme('odd-theme', answer)).toBeNull()
    }
  })

  it('reads a partial theme without inventing the rest', () => {
    expect(cleanTheme('half-theme', { dark: { '--card': '#111' } })).toEqual({
      id: 'half-theme',
      name: 'half-theme',
      light: {},
      dark: { '--card': '#111' },
      chart: undefined,
      chartLight: undefined,
    })
    expect(warn).not.toHaveBeenCalled()
  })

  it('keeps the known chart colours only', () => {
    const theme = cleanTheme('chart-theme', {
      light: {},
      dark: {},
      chart: { grid: '#222', upCandle: 'url(paper.png)', extra: '#333' },
    })
    expect(theme?.chart).toEqual({ grid: '#222' })
  })

  it('tells the author once what was left out', () => {
    const answer = { light: { '--card': 'url(paper.png)' }, dark: {} }
    cleanTheme('noisy-theme', answer)
    cleanTheme('noisy-theme', answer)
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0]?.[0])).toContain('light --card')
  })
})

describe('applyTheme', () => {
  const real = {
    document: globalThis.document,
    localStorage: globalThis.localStorage,
  }
  afterEach(() => {
    Object.assign(globalThis, real)
  })

  it('writes the same clean values to the page and to the cache', () => {
    const tag = { textContent: '' }
    const cache = new Map<string, string>()
    Object.assign(globalThis, {
      document: { getElementById: () => tag },
      localStorage: {
        setItem: (key: string, value: string) => cache.set(key, value),
      },
    })

    applyTheme({
      id: 'any',
      name: 'Any',
      light: { '--card': '#ffffff', '--border': 'red } .x { color: blue' },
      dark: { '--card': '#111111', '--ring': 'url(paper.png)' },
    })

    const css = ':root {\n  --card: #ffffff;\n}\n.dark {\n  --card: #111111;\n}'
    expect(tag.textContent).toBe(css)
    expect([...cache.values()]).toEqual([css])
  })
})
