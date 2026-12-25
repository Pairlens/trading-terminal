// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'bun:test'
import sharp from 'sharp'
import { FAMILIES, PLUGINS } from '../../plugins/catalog'
import { FACTS } from '../../plugins/facts'
import { HEX, isFilm } from '../page'
import { PAGES } from '../pages'
import type { Photo } from '../page'

const MARKETING = join(import.meta.dir, '..', '..', '..', '..')
const inPublic = (path: string) => join(MARKETING, 'public', path)

/** Everything in a page that is a photo, wherever it sits. */
function photosIn(value: unknown): Array<Photo> {
  if (typeof value !== 'object' || value === null) return []
  const own = 'src' in value && 'width' in value ? [value as Photo] : []
  return [...own, ...Object.values(value).flatMap(photosIn)]
}

const twice = (values: ReadonlyArray<string>) =>
  values.filter((value, at) => values.indexOf(value) !== at)

describe('the pages of the plugins', () => {
  test('there is one for each, at an address of its own', () => {
    expect(PAGES.map(({ id }) => id)).toEqual(PLUGINS.map(({ id }) => id))
    expect(twice(PAGES.map(({ address }) => address))).toEqual([])
    for (const { slug } of PAGES) expect(slug).toMatch(/^[a-z0-9-]+$/)
    // The community has a folder of that name.
    expect(PAGES.some(({ slug }) => slug === 'community')).toBe(false)
  })

  test('a search engine shows all of the title and the description', () => {
    expect(twice(PAGES.map(({ title }) => title))).toEqual([])
    expect(twice(PAGES.map(({ description }) => description))).toEqual([])
    const cut = PAGES.filter(
      ({ title, description }) =>
        title.length > 62 ||
        description.length < 110 ||
        description.length > 160,
    )
    expect(cut.map(({ slug }) => slug)).toEqual([])
  })

  test('no long dashes', () => {
    const written = PAGES.filter((page) => /[–—]/.test(JSON.stringify(page)))
    expect(written.map(({ slug }) => slug)).toEqual([])
  })

  test('who cannot trade there reads it first', () => {
    const silent = PAGES.filter(({ id, faq }) => {
      const { refused = [], look = [] } = FACTS[id]
      return (
        [...refused, ...look].includes('US') &&
        !JSON.stringify(faq).includes('United States')
      )
    })
    expect(silent.map(({ slug }) => slug)).toEqual([])
  })

  test('the photos are there, in the size the page keeps free', async () => {
    const wrong = await Promise.all(
      photosIn(PAGES).map(async ({ src, width, height, alt }) => {
        if (!existsSync(inPublic(src))) return `${src} is missing`
        const real = await sharp(inPublic(src)).metadata()
        if (real.width !== width || real.height !== height)
          return `${src} is ${real.width}x${real.height}`
        return alt ? undefined : `${src} has no description`
      }),
    )
    expect(wrong.filter(Boolean)).toEqual([])
  })

  test('so are the clips', () => {
    const clips = PAGES.flatMap(({ shown }) =>
      shown && isFilm(shown) ? [shown.clip] : [],
    )
    for (const clip of clips)
      expect([clip, existsSync(inPublic(`screens/${clip}.mp4`))]).toEqual([
        clip,
        true,
      ])
  })

  test('each leads on to others, and none is a dead end', () => {
    const near = new Map(PAGES.map((page) => [page.id, page.near]))
    for (const [id, others] of near) {
      expect([id, others.length]).toEqual([id, 4])
      expect([id, others.filter((it) => it === id || !near.has(it))]).toEqual([
        id,
        [],
      ])
    }
    // Everything but the themes has a card. A crawler sees one theme there.
    const themes: ReadonlyArray<string> = FAMILIES.themes.plugins.map(
      ({ id }) => id,
    )
    const found = new Set([...near.keys()].filter((id) => !themes.includes(id)))
    found.add('cyberpunk-neon')
    for (const id of found) for (const next of near.get(id)!) found.add(next)
    expect(themes.filter((id) => !found.has(id))).toEqual([])
  })
})

test('the six colours are the ones of the design system', () => {
  const tokens = readFileSync(
    join(MARKETING, '../../packages/design-system/src/styles/tokens.css'),
    'utf8',
  )
  for (const [name, hex] of Object.entries(HEX))
    expect(tokens).toContain(`--field-${name}: ${hex};`)
})
