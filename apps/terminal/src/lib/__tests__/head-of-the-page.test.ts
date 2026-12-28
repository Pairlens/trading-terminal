// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
//
// What a build writes at the top of the page: which files a browser is told to
// fetch before any code runs, what colour it starts in, and the pictures an
// iPhone shows before there is a page.
import { describe, expect, test } from 'bun:test'

import { startLinks } from '../../../scripts/ask-ahead'
import { firstGround } from '../../../scripts/first-ground'
import {
  IPHONES,
  LAUNCH_MARK,
  launchImage,
  launchLinks,
  outlineMark,
} from '../../../scripts/launch-images'
import { drawOutline } from '../../../scripts/outline'

const PUBLIC = new URL('../../../public/', import.meta.url)

type Visitor = {
  path?: string
  width?: number
  language?: string
  stored?: Record<string, string>
  systemDark?: boolean
}

/** Runs the inline script of a piece of head for a visitor. */
function run(head: string, who: Visitor) {
  const script = /<script>([\s\S]*)<\/script>/.exec(head)?.[1]
  if (!script) throw new Error('no script in it')
  const asked: Array<string> = []
  const meta = { content: 'dark' }
  let removed = false
  const { path = '/', width = 402, language = 'en-US', stored = {} } = who
  const page = {
    currentScript: { remove: () => (removed = true) },
    createElement: () => ({}),
    head: { appendChild: (link: { href: string }) => asked.push(link.href) },
    querySelector: () => ({
      setAttribute: (_: string, value: string) => (meta.content = value),
    }),
  }
  const matchMedia = (query: string) => ({
    matches: query.includes('prefers-color-scheme')
      ? who.systemDark !== false
      : width <= 767,
  })
  new Function(
    'document',
    'localStorage',
    'navigator',
    'location',
    'matchMedia',
    script,
  )(
    page,
    { getItem: (key: string) => stored[key] ?? null },
    { language },
    { pathname: path },
    matchMedia,
  )
  return { asked, removed, ground: meta.content }
}

describe('files asked for ahead', () => {
  const head = startLinks({
    everyone: ['assets/a.js'],
    phone: ['assets/phone.js'],
    languages: {
      en: 'assets/en.js',
      es: 'assets/es.js',
      zh: 'assets/zh.js',
      'zh-Hant': 'assets/zh-Hant.js',
    },
  })
  const asked = (who: Visitor) => run(head, who).asked

  test('everybody gets the same links, behind the stylesheet in the queue', () => {
    expect(head).toStartWith(
      '<link rel="modulepreload" href="/assets/a.js" fetchpriority="low"/>',
    )
  })

  test('a phone asks for its own shell, on Discover and on a market', () => {
    expect(asked({})).toEqual(['/assets/en.js', '/assets/phone.js'])
    expect(asked({ path: '/spot/okx/BTC-USDT' })).toContain('/assets/phone.js')
  })

  test('the tour on a phone and a computer do without it', () => {
    expect(asked({ path: '/onboarding' })).toEqual(['/assets/en.js'])
    expect(asked({ width: 1440 })).toEqual(['/assets/en.js'])
  })

  test('the language is the one the terminal opens in', () => {
    expect(asked({ language: 'es-AR' })[0]).toBe('/assets/es.js')
    const stored = { 'pairlens:language': '"es"' }
    expect(asked({ stored })[0]).toBe('/assets/es.js')
  })

  test('where the language is not obvious, none is asked for', () => {
    expect(asked({ language: 'zh-TW' })).toEqual(['/assets/phone.js'])
    expect(asked({ language: 'nl' })).toEqual(['/assets/phone.js'])
  })

  test('a setting nobody can read costs nothing', () => {
    const stored = { 'pairlens:language': '{' }
    expect(asked({ stored })).toEqual(['/assets/en.js', '/assets/phone.js'])
  })

  test('it leaves the head as React wrote it', () => {
    expect(run(head, {}).removed).toBe(true)
    expect(run(firstGround(), {}).removed).toBe(true)
  })
})

describe('the first ground', () => {
  const ground = (who: Visitor) => run(firstGround(), who).ground

  test('is dark, like the terminal of somebody who has chosen nothing', () => {
    expect(ground({ systemDark: false })).toBe('dark')
    expect(ground({ stored: { theme: 'dark' } })).toBe('dark')
  })

  test('is light for who has chosen the light look', () => {
    expect(ground({ stored: { theme: 'light' } })).toBe('light')
    const stored = { theme: 'system' }
    expect(ground({ stored, systemDark: false })).toBe('light')
    expect(ground({ stored, systemDark: true })).toBe('dark')
  })
})

describe('the pictures an iPhone starts with', () => {
  test('each has exactly the pixels of its screen, or iOS ignores it', async () => {
    for (const phone of IPHONES) {
      const file = Bun.file(new URL(launchImage(phone), PUBLIC))
      const head = new DataView(await file.slice(0, 24).arrayBuffer())
      expect([
        launchImage(phone),
        head.getUint32(16),
        head.getUint32(20),
      ]).toEqual([
        launchImage(phone),
        phone.width * phone.scale,
        phone.height * phone.scale,
      ])
    }
  })

  test('no two are for the same screen', () => {
    expect(new Set(IPHONES.map(launchImage)).size).toBe(IPHONES.length)
    expect(launchLinks().match(/apple-touch-startup-image/g)).toHaveLength(
      IPHONES.length,
    )
  })

  // Red after a change to the outline of a phone's first screen? Draw them
  // again: `bun run build:app && bun run scripts/draw-launch-images.ts`.
  test('they show the outline the page starts with today', async () => {
    const drawnFrom = await Bun.file(new URL(LAUNCH_MARK, PUBLIC)).text()
    expect(drawnFrom.trim()).toBe(outlineMark(drawOutline()))
  })
})
