// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'bun:test'
import { ADDRESSES, isDocs, isInside, isPlugin, pageAt } from '../pages'
import { CATALOG } from '@/components/charts/catalog/pages'
import { travellerTo } from '@/scripts/logo-flight'

const src = join(import.meta.dir, '../..')
const read = (path: string) => readFileSync(join(src, path), 'utf8')
const tokens = read('../../../packages/design-system/src/styles/tokens.css')

/** Where the first ground of a page is written down. */
function sourceOf(address: string): string {
  if (address === '/') return read('pages/index.astro')
  if (address === '/docs') return read('layouts/DocsLayout.astro')
  if (address === '/privacy' || address === '/terms')
    return read('layouts/LegalLayout.astro')
  return read(`pages${address}.astro`)
}

describe('the ground a page opens on', () => {
  for (const address of ADDRESSES)
    test(address, () => {
      const on = pageAt(address)?.on
      // The colour a phone gives to its own bars is the colour of the top.
      const color = /themeColor="(#\w{6})"/.exec(sourceOf(address))?.[1]
      if (on === 'page') expect(color).toBeUndefined()
      else expect(tokens.includes(`--field-${on}: ${color};`)).toBe(true)
    })
})

describe('which page is at an address', () => {
  test('with or without what comes after it', () => {
    expect(pageAt('/charts/')).toBe(pageAt('/charts'))
    expect(pageAt('/#features')).toBe(pageAt('/'))
    expect(pageAt('/affiliates?from=x')?.name).toBe('Affiliates')
  })

  test('every article is the docs', () => {
    expect(pageAt('/docs/quickstart')?.name).toBe('Docs')
    expect(isDocs('/docs')).toBe(true)
    expect(isDocs('/docsify')).toBe(false)
  })

  test('every plugin is Plugins', () => {
    const paths = ['/plugins/kraken', '/plugins/community/jane-colors/']
    for (const path of paths) {
      expect(pageAt(path)).toBe(pageAt('/plugins'))
      expect(isPlugin(path)).toBe(true)
    }
    for (const path of ['/plugins', '/plugins/', '/plugins/#community'])
      expect(isPlugin(path)).toBe(false)
  })

  test('every page about the charts is Charts', () => {
    for (const { path } of Object.values(CATALOG)) {
      expect(pageAt(`${path}/#rsi`)).toBe(pageAt('/charts'))
      expect(isInside(path)).toBe(true)
    }
    for (const path of ['/charts', '/charts/', '/charts#style'])
      expect(isInside(path)).toBe(false)
  })

  test('every comparison is Compare', () => {
    expect(pageAt('/compare/tradingview#lines')).toBe(pageAt('/compare'))
    expect(isInside('/compare/tradingview')).toBe(true)
    for (const path of ['/compare', '/compare/', '/compare#which'])
      expect(isInside(path)).toBe(false)
  })

  test('the logo that goes there', () => {
    expect(travellerTo('/plugins/kraken')).toBe('kraken')
    expect(travellerTo('/plugins/community/jane-colors/')).toBe('jane-colors')
    expect(travellerTo('/plugins/')).toBeUndefined()
    expect(travellerTo('/docs/plugins/kraken')).toBeUndefined()
  })

  test('nothing, for what is not a page', () => {
    expect(pageAt('/llms.txt')).toBeUndefined()
    expect(pageAt('/nowhere')).toBeUndefined()
  })
})
