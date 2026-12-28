// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What a search engine, a shared link and an agent get to read.
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, test } from 'bun:test'
import { isoDate, longDate, updatedIn } from '../doc-dates'
import { ADDRESSES } from '../pages'
import { shortDescription } from '../seo'
import { sharePicture } from '../share-picture'

const site = join(import.meta.dir, '../../..')
const read = (path: string) => readFileSync(join(site, path), 'utf8')
const docs = readdirSync(join(site, 'src/content/docs')).map((file) => ({
  file,
  source: read(`src/content/docs/${file}`),
}))

describe('a description in a page of results', () => {
  const first =
    'How a candle is drawn, what each part of it means and why it moves.'
  const enough = `${first} Then the rest.`
  const long = `${'X'.repeat(160)}.`

  test('ends with the last whole sentence that fits', () => {
    expect(shortDescription(`${enough} ${long}`)).toBe(enough)
    expect(shortDescription(enough)).toBe(enough)
  })

  test('is the whole text when the sentences that fit say too little', () => {
    expect(shortDescription(`For teams. ${long}`)).toBe(`For teams. ${long}`)
    expect(shortDescription(`${long} Two.`)).toBe(`${long} Two.`)
  })

  test('does not stop at a dot inside a name', () => {
    const text = 'Import from pairlens.ta and Gate.io here.'
    expect(shortDescription(text)).toBe(text)
  })
})

describe('the articles of the docs', () => {
  test('say when they were changed, in a way the sitemap can read', () => {
    expect(isoDate('2 DEC 2026')).toBe('2026-12-02')
    expect(longDate('27 DEC 2026')).toBe('27 December 2026')
    for (const { file, source } of docs)
      expect([file, updatedIn(source)]).toEqual([
        file,
        expect.stringMatching(/^20\d\d-(0[1-9]|1[0-2])-\d\d$/),
      ])
  })

  test('each have a title of their own', () => {
    const titles = docs.map(
      ({ source }) =>
        /^searchTitle: (.+)$/m.exec(source)?.[1] ??
        /^title: (.+)$/m.exec(source)?.[1],
    )
    expect(new Set(titles).size).toBe(docs.length)
  })
})

describe('one address for each page', () => {
  test('the site and its host agree on it', () => {
    expect(JSON.parse(read('vercel.json')).trailingSlash).toBe(false)
    expect(read('astro.config.mjs')).toContain("trailingSlash: 'never'")
  })
})

describe('the picture of a shared link', () => {
  // The home page and the docs share the one of the site, and the legal pages
  // are nobody's link to share.
  const shared = ['/', '/docs', '/privacy', '/terms']
  for (const address of ADDRESSES.filter((it) => !shared.includes(it)))
    test(address, () => {
      expect(read(`src/pages${address}.astro`)).toContain(
        `image="/og${address}.png"`,
      )
      expect(existsSync(join(site, `public/og${address}.png`))).toBe(true)
    })

  test('has a new address when it changes', () => {
    expect(read('src/layouts/SiteLayout.astro')).toContain(
      'new URL(sharePicture(image), Astro.site)',
    )
    const folder = mkdtempSync(join(tmpdir(), 'share-picture-'))
    const addressOf = (drawing: string) => {
      writeFileSync(join(folder, 'og.png'), drawing)
      return sharePicture('/og.png', folder)
    }
    expect(addressOf('the old logo')).not.toBe(addressOf('the new logo'))
    expect(addressOf('the new logo')).toBe(addressOf('the new logo'))
  })

  // It is written there by hand, because the two are built apart.
  test('is the one the web terminal names', () => {
    expect(read('../terminal/src/routes/__root.tsx')).toContain(
      `'https://pairlens.finance${sharePicture('/og.png', join(site, 'public'))}'`,
    )
  })
})
