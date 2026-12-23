// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** The promises the stylesheets make to whoever imports them. */
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'bun:test'

import { STYLES, read, stylesheets, varsOn } from './css.ts'

const PACKAGE = path.join(STYLES, '..', '..')

/** The files an entry pulls in, itself included. */
function entry(file: string): Array<string> {
  const imports = [...read(file).matchAll(/@import '\.\/([^']+)'/g)]
  return [file, ...imports.map(([, name]) => name)]
}

const classNames = (css: string) =>
  new Set([...css.matchAll(/\.(pds-[a-z\d-]+)/g)].map(([, name]) => name))

describe('two scenarios, one set of components', () => {
  test('the site and the terminal name exactly the same sizes', () => {
    const names = (file: string) => Object.keys(varsOn(file, ':root')).sort()
    // --radius belongs to the terminal's themes. The site has no themes.
    expect(
      names('scenario/terminal.css').filter((n) => n !== '--radius'),
    ).toEqual(names('scenario/site.css'))
  })

  for (const file of ['site.css', 'terminal.css']) {
    test(`${file} sets every variable its components read`, () => {
      const css = entry(file).map(read).join('\n')
      const set = new Set(
        [...css.matchAll(/(--[\w-]+)\s*:/g)].map(([, name]) => name),
      )
      // With a fallback it is optional: a theme's --chart-2, an element's --hue.
      const needed = [...css.matchAll(/var\((--[\w-]+)\)/g)].map(([, n]) => n)
      expect([...new Set(needed)].filter((name) => !set.has(name))).toEqual([])
    })
  }

  test('no component sets a colour of its own', () => {
    // The page curl of the sticker and the side of a key are shading, not
    // colours anybody picks.
    const allowed = ['components/objects.css', 'components/code.css']
    const offenders = stylesheets()
      .filter((file) => file.startsWith('components/'))
      .filter((file) => !allowed.includes(file))
      .filter((file) => /#[\da-f]{3,8}\b|rgb\(|oklch\(/i.test(read(file)))
    expect(offenders).toEqual([])
  })
})

describe('living next to @pairlens/ui and Tailwind', () => {
  test('nothing is styled outside a layer, so a utility always wins', () => {
    for (const file of stylesheets()) {
      if (!file.startsWith('components/') && file !== 'base.css') continue
      const outside = read(file)
        .replace(
          /@(layer|keyframes|property)[^{]*\{(?:[^{}]|\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\})*\}/g,
          '',
        )
        .trim()
      expect(outside, file).toBe('')
    }
  })

  test('every class carries the prefix', () => {
    for (const file of stylesheets()) {
      const own = [...read(file).matchAll(/\.([a-z][\w-]*)(?=[\s,:.{>)[])/g)]
        .map(([, name]) => name)
        .filter((name) => !name.startsWith('pds-'))
      expect(
        own.filter((name) => !['dark', 'light', 'css'].includes(name)),
        file,
      ).toEqual([])
    }
  })

  test('the Tailwind file adds no spacing and no type sizes', () => {
    // --spacing-tile would turn pl-tile into a padding utility, and
    // tailwind-merge reads an unknown text-* size as a colour and drops it.
    expect(read('tailwind.css')).not.toMatch(/--(spacing|text)-/)
  })

  test('the Tailwind file only names tokens that exist', () => {
    const tokens = {
      ...varsOn('tokens.css', ':root'),
      ...varsOn('fonts.css', ':root'),
    }
    for (const [, name] of read('tailwind.css').matchAll(
      /var\((--[\w-]+)\)/g,
    )) {
      expect(tokens[name], name).toBeDefined()
    }
  })
})

describe('the components and the stylesheets agree', () => {
  const source = readdirSync(path.join(PACKAGE, 'src/react'))
    .map((file) => readFileSync(path.join(PACKAGE, 'src/react', file), 'utf8'))
    .concat(readFileSync(path.join(PACKAGE, 'src/classes.ts'), 'utf8'))
    .join('\n')
  const site = classNames(entry('site.css').map(read).join('\n'))
  const terminal = classNames(entry('terminal.css').map(read).join('\n'))

  test('every class a component writes is styled', () => {
    const written = [
      ...source.matchAll(/'(pds-[a-z\d-]+)[' ]|"(pds-[a-z\d-]+)"/g),
    ].map(([, single, double]) => single || double)
    expect(written.length).toBeGreaterThan(60)
    expect(
      [...new Set(written)].filter(
        (name) => !site.has(name) && !terminal.has(name),
      ),
    ).toEqual([])
  })

  test('green and red buttons exist in the terminal only', () => {
    expect(site.has('pds-button-buy')).toBe(false)
    expect(terminal.has('pds-button-buy')).toBe(true)
  })

  test('what sells stays out of the terminal', () => {
    for (const name of [
      'pds-receipt',
      'pds-sticker',
      'pds-door',
      'pds-column',
    ]) {
      expect(site.has(name)).toBe(true)
      expect(terminal.has(name)).toBe(false)
    }
  })
})

test('nobody typed a long dash', () => {
  const files = readdirSync(PACKAGE, { recursive: true, encoding: 'utf8' })
    .filter((file) => !file.includes('node_modules'))
    .filter((file) => /\.(css|tsx?|md|html)$/.test(file))
  const dash = /[\u2013\u2014]/
  expect(
    files.filter((file) =>
      dash.test(readFileSync(path.join(PACKAGE, file), 'utf8')),
    ),
  ).toEqual([])
})
