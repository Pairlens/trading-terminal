// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { Suspense, createElement } from 'react'
import { renderToString } from 'react-dom/server'
import {
  isChunkLoadError,
  lazyChunk,
  lazyChunkParts,
  preloadChunk,
} from '@/lib/lazy-chunk'

describe('isChunkLoadError', () => {
  test('recognises every engine wording for a chunk that went missing', () => {
    // The one the deployed terminal actually reported.
    expect(
      isChunkLoadError(
        new Error(
          'Failed to fetch dynamically imported module: https://terminal.pairlens.finance/assets/user-settings-sections-BdfaNQFD.js',
        ),
      ),
    ).toBe(true)
    expect(
      isChunkLoadError(new Error('error loading dynamically imported module')),
    ).toBe(true)
    expect(
      isChunkLoadError(new Error('Importing a module script failed.')),
    ).toBe(true)
    // The SPA fallback answering a missing asset with the shell HTML.
    expect(
      isChunkLoadError(
        new Error(
          'Failed to load module script: Expected a JavaScript module script but the server responded with a MIME type of "text/html".',
        ),
      ),
    ).toBe(true)
    expect(
      isChunkLoadError(new Error('Unable to preload CSS for /a.css')),
    ).toBe(true)
  })

  test('accepts a bare string as well as an Error', () => {
    expect(
      isChunkLoadError('Failed to fetch dynamically imported module'),
    ).toBe(true)
  })

  test('a module that throws while evaluating is not a chunk error', () => {
    // These must reach the error boundary: reloading would loop on a real bug.
    expect(
      isChunkLoadError(new Error('Cannot read properties of undefined')),
    ).toBe(false)
    expect(isChunkLoadError(new TypeError('x is not a function'))).toBe(false)
    expect(isChunkLoadError(new Error('NetworkError when fetching /api'))).toBe(
      false,
    )
  })

  test('non-errors never match', () => {
    expect(isChunkLoadError(null)).toBe(false)
    expect(isChunkLoadError(undefined)).toBe(false)
    expect(isChunkLoadError({})).toBe(false)
    expect(isChunkLoadError(new Error(''))).toBe(false)
  })
})

describe('lazyChunkParts', () => {
  test('the second part of a chunk that is here draws without waiting', async () => {
    let loads = 0
    const part = lazyChunkParts(async () => {
      loads += 1
      return {
        First: () => createElement('i', null, 'first'),
        Second: () => createElement('b', null, 'second'),
      }
    })
    const First = part((chunk) => chunk.First)
    const Second = part((chunk) => chunk.Second)

    // renderToString has no way to wait: a part that suspends is an error.
    expect(() => renderToString(createElement(First))).toThrow()
    await Promise.resolve()
    await new Promise((done) => setTimeout(done, 0))

    expect(renderToString(createElement(First))).toBe('<i>first</i>')
    expect(renderToString(createElement(Second))).toBe('<b>second</b>')
    expect(loads).toBe(1)
  })

  test('a page can ask for the chunk before it draws a part', async () => {
    const part = lazyChunkParts(async () => ({
      Only: () => createElement('i', null, 'only'),
    }))
    const Only = part((chunk) => chunk.Only)
    part.warm()
    await new Promise((done) => setTimeout(done, 0))
    expect(renderToString(createElement(Only))).toBe('<i>only</i>')
  })
})

describe('a chunk brought ahead of time', () => {
  const Hello = () => createElement('p', null, 'hello')

  test('is drawn at once, without the skeleton', async () => {
    let imports = 0
    const Pane = lazyChunk(() => {
      imports++
      return Promise.resolve({ default: Hello })
    })
    await preloadChunk(Pane)
    await preloadChunk(Pane)

    const markup = renderToString(
      createElement(
        Suspense,
        { fallback: createElement('i', null, 'loading') },
        createElement(Pane),
      ),
    )
    expect(markup).toContain('hello')
    expect(markup).not.toContain('loading')
    expect(imports).toBe(1)
  })

  test('one that does not come is asked for again when it is needed', async () => {
    let online = false
    const Pane = lazyChunk(() =>
      online
        ? Promise.resolve({ default: Hello })
        : Promise.reject(
            new Error('Failed to fetch dynamically imported module: /a.js'),
          ),
    )
    await preloadChunk(Pane)
    online = true
    await preloadChunk(Pane)
    expect(renderToString(createElement(Pane))).toContain('hello')
  })

  test('leaves a component of somebody else alone', async () => {
    await preloadChunk(Hello)
  })
})
