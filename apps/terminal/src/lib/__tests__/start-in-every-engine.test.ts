// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
//
// Two things that kept the terminal from starting and that no browser test can
// see: an `await` outside a function, which Safari's engine trips over, and a
// window that has no width yet, which was taken for a phone.
import { describe, expect, test } from 'bun:test'

import { topLevelAwaits } from '../../../scripts/no-top-level-await'
import { VIEWPORT_MODE_SCRIPT } from '../viewport-mode-script'

describe('an await outside a function', () => {
  test('is found wherever it stands', () => {
    expect(topLevelAwaits('const a = await b()')).toEqual(['await b()'])
    expect(topLevelAwaits('if (x) { await y() }')).toEqual(['await y()'])
    expect(topLevelAwaits('for await (const a of b) {}')).toHaveLength(1)
  })

  test('and one inside a function is not', () => {
    expect(
      topLevelAwaits(
        'async function a() { await b() }\nconst c = async () => await d\nclass E { async f() { await g } }',
      ),
    ).toEqual([])
  })
})

/** What the page is stamped with in a window like this one. */
function stampedWith(who: {
  window: number
  screen: number
  paper?: boolean
}): string | undefined {
  const dataset: { viewport?: string } = {}
  const page = {
    innerWidth: who.window,
    screen: { width: who.screen },
    matchMedia: (query: string) => ({
      matches: query === 'print' ? who.paper === true : who.window <= 767,
      addEventListener: () => {},
    }),
    addEventListener: () => {},
  }
  new Function('window', 'document', VIEWPORT_MODE_SCRIPT)(page, {
    documentElement: { dataset },
  })
  return dataset.viewport
}

describe('which terminal a window gets', () => {
  test('goes by its width', () => {
    expect(stampedWith({ window: 402, screen: 402 })).toBe('mobile')
    expect(stampedWith({ window: 1440, screen: 1440 })).toBe('desktop')
    expect(stampedWith({ window: 500, screen: 1440 })).toBe('mobile')
  })

  test('a window behind the splash has none, and is as wide as its screen', () => {
    expect(stampedWith({ window: 0, screen: 1440 })).toBe('desktop')
    expect(stampedWith({ window: 0, screen: 402 })).toBe('mobile')
  })

  test('paper changes nothing', () => {
    expect(
      stampedWith({ window: 794, screen: 402, paper: true }),
    ).toBeUndefined()
  })
})
