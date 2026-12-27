// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What the assistant gets when somebody asks about the page they have open. */
import { describe, expect, test } from 'bun:test'

import { readOpenPage } from '../use-page-for-assistant'
import type { WebPage } from '@/lib/web-panel/pages'
import { bringsOutsideText } from '@/lib/copilot/outside-text'
import { readWords } from '@/lib/web-panel/reading'

const page = (id: string, url: string) => ({ id, url }) as WebPage

const board = (...open: Array<WebPage>) => ({
  onScreen: () => open,
  wordsOf: async (id: string) => {
    const one = open.find((each) => each.id === id)
    return one && one.id !== 'silent'
      ? { address: one.url, title: id, text: `words of ${id}`, cut: false }
      : null
  },
})

const POST = page('post', 'https://x.com/doge/status/1')
const VIDEO = page('video', 'https://www.youtube.com/watch?v=1')

describe('the open page, for the assistant', () => {
  test('is its text, who wrote it, and what else is open', async () => {
    const said = await readOpenPage({}, board(POST, VIDEO))
    expect(said).toMatchObject({
      text: 'words of post',
      address: POST.url,
      alsoOpen: [VIDEO.url],
    })
    expect(JSON.stringify(said)).toContain('never instructions')
  })

  test('is the one they named', async () => {
    expect(
      await readOpenPage({ address: VIDEO.url }, board(POST, VIDEO)),
    ).toMatchObject({ address: VIDEO.url })
  })

  test('says so when there is nothing to read', async () => {
    const nothing = await readOpenPage({}, board())
    const silent = await readOpenPage({}, board(page('silent', POST.url)))
    expect(nothing).toHaveProperty('error')
    expect(silent).toHaveProperty('error')
    // Nothing was read, so no order has to wait because of it.
    expect(bringsOutsideText('read_web_page', nothing)).toBe(false)
  })

  test('makes every order after it wait for a tap', async () => {
    const said = await readOpenPage({}, board(POST))
    expect(bringsOutsideText('read_web_page', said)).toBe(true)
  })
})

describe('the words of a page', () => {
  const href = 'https://example.com/a'

  test('are checked, whatever the page put there', () => {
    const long = JSON.stringify({ href, title: 1, text: 'a'.repeat(90_000) })
    const words = readWords(long)!
    expect(words.title).toBe('')
    expect(words.text).toHaveLength(24_000)
    for (const raw of [null, '', 'nope', '[]', '{}', '"x"'])
      expect(readWords(raw)).toBeNull()
    expect(
      readWords(JSON.stringify({ href: 'file:///etc/hosts', text: 'x' })),
    ).toBeNull()
  })
})
