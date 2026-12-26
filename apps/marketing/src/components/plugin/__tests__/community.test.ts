// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'bun:test'
import { EXAMPLES } from '../../plugins/content'
import { communityPage, isOurs, logoOf, tidy } from '../community'
import type { CommunityManifest, CommunityPlugin } from '../community'

const FOLDER = join(import.meta.dir, '../../../../../registry/community')
const read = (id: string, name: string) =>
  JSON.parse(readFileSync(join(FOLDER, id, name), 'utf8'))
const plugins: Array<CommunityPlugin> = readdirSync(FOLDER, {
  withFileTypes: true,
})
  .filter((it) => it.isDirectory())
  .map(({ name }) => ({
    manifest: read(name, 'manifest.json'),
    store: read(name, 'store.json'),
  }))

describe('the community plugins in the registry', () => {
  test('all make a page', () => {
    for (const plugin of plugins) {
      const page = communityPage(plugin)
      expect(page.address).toBe(`/plugins/community/${plugin.manifest.id}`)
      expect(page.title.length).toBeLessThanOrEqual(62)
      expect(page.description.length).toBeLessThanOrEqual(158)
      expect(page.description).toMatch(/[.!?]$/)
      expect(JSON.stringify(page)).not.toMatch(/[–—]/)
    }
  })

  test('ours have a line on /plugins', () => {
    const ours = plugins.filter(isOurs).map(({ manifest }) => manifest.id)
    expect(Object.keys(EXAMPLES).sort()).toEqual(ours.sort())
  })
})

describe('what an author sends in', () => {
  const manifest: CommunityManifest = {
    id: 'jane-colors',
    name: 'Colors',
    version: '1.0.0',
    author: 'Jane',
    capabilities: [{ id: 'theme:override' }],
  }

  test('ends in a full stop and has no long dashes', () => {
    expect(tidy('Three scripts — copy them')).toBe('Three scripts, copy them.')
    expect(tidy('Shows 5–10 rows. Really!')).toBe('Shows 5 to 10 rows. Really!')
  })

  test('says who it is from, and that it is not from us', () => {
    const page = communityPage({
      manifest,
      store: { githubUser: 'jane', tagline: 'Colors' },
    })
    expect(page.author).toBe('jane')
    expect(page.maker.answer).toBe('Built by the community.')
    expect(page.gives).toBeUndefined()
  })

  test('cannot put anything but a colour in a style', () => {
    const colors = ['#112233', 'red;background:url(//x)', '#fff', '#0b1418']
    const page = communityPage({
      manifest: {
        ...manifest,
        theme: { previewColors: { dark: colors, light: colors.slice(1, 2) } },
      },
      store: { githubUser: 'jane', tagline: 'Colors' },
    })
    expect(page.palette).toEqual([
      { name: 'Dark', colors: ['#112233', '#fff', '#0b1418'] },
    ])
    expect(logoOf(manifest)).toStartWith('/logos/')
  })
})
