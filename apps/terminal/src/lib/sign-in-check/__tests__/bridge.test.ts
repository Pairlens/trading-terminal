// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'bun:test'

import { BRIDGE_MESSAGE_TYPE, SIGN_IN_CHECK_ACTION } from '../config'

/**
 * public/turnstile-bridge.js runs on terminal.pairlens.finance and hands a
 * solved token to whoever asked. These run the real file against a fake page
 * to pin who it hands the token to.
 */

const PUBLIC_DIR = join(import.meta.dir, '..', '..', '..', '..', 'public')
const LOCALES_DIR = join(import.meta.dir, '..', '..', '..', 'locales')
const SOURCE = readFileSync(join(PUBLIC_DIR, 'turnstile-bridge.js'), 'utf8')

type Handler = () => void
type RenderOptions = Record<string, unknown> & {
  callback?: (token: string) => void
  'error-callback'?: (code: string) => unknown
}

function runBridge(search: string, opener: unknown = null) {
  const texts: Record<string, { textContent: string }> = {
    title: { textContent: '' },
    sub: { textContent: '' },
  }
  const attributes: Record<string, string> = {}
  const scripts: Array<{
    src: string
    async: boolean
    handlers: Record<string, Handler>
  }> = []
  const replaced: Array<string> = []
  const posted: Array<{ message: unknown; target: string }> = []
  const rendered: Array<{ target: unknown; options: RenderOptions }> = []
  let closed = false

  const document = {
    title: '',
    documentElement: {
      setAttribute: (name: string, value: string) => {
        attributes[name] = value
      },
    },
    getElementById: (id: string) => texts[id] ?? null,
    createElement: () => {
      const script = {
        src: '',
        async: false,
        handlers: {} as Record<string, Handler>,
        addEventListener(type: string, handler: Handler) {
          this.handlers[type] = handler
        },
      }
      scripts.push(script)
      return script
    },
    head: { appendChild: () => undefined },
  }
  const window: Record<string, unknown> = {
    URLSearchParams,
    opener,
    close: () => {
      closed = true
    },
  }
  const location = {
    search,
    replace: (url: string) => replaced.push(url),
  }
  if (opener && typeof opener === 'object') {
    ;(opener as { postMessage: unknown }).postMessage = (
      message: unknown,
      target: string,
    ) => posted.push({ message, target })
  }

  new Function('window', 'document', 'location', SOURCE)(
    window,
    document,
    location,
  )

  return {
    texts,
    attributes,
    scripts,
    replaced,
    posted,
    rendered,
    document,
    get closed() {
      return closed
    },
    /** The Cloudflare script loaded; returns the options it rendered with. */
    load(): RenderOptions {
      window.turnstile = {
        render: (target: unknown, options: RenderOptions) => {
          rendered.push({ target, options })
          return 'widget-1'
        },
      }
      scripts[0]?.handlers.load?.()
      const options = rendered[0]?.options
      if (!options) throw new Error('nothing rendered')
      return options
    },
  }
}

const KEY = '1x00000000000000000000AA'

describe('turnstile bridge page', () => {
  test('window mode hands the token to the navigation the app intercepts', () => {
    const page = runBridge(`?sitekey=${KEY}&theme=dark&lang=es&mode=window`)
    expect(page.scripts[0]?.src).toBe(
      'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit',
    )
    const options = page.load()
    expect(options).toMatchObject({
      sitekey: KEY,
      action: SIGN_IN_CHECK_ACTION,
      theme: 'dark',
      language: 'es',
    })
    options.callback?.('0.tok/en+=')
    expect(page.replaced).toEqual(['/turnstile-done?token=0.tok%2Fen%2B%3D'])
    // One answer only.
    options.callback?.('second')
    expect(page.replaced).toHaveLength(1)
  })

  test('failures are reported the same way', () => {
    const page = runBridge(`?sitekey=${KEY}`)
    page.scripts[0]?.handlers.error?.()
    expect(page.replaced).toEqual(['/turnstile-done?error=blocked'])

    const failing = runBridge(`?sitekey=${KEY}`)
    expect(failing.load()['error-callback']?.('110200')).toBe(true)
    expect(failing.replaced).toEqual(['/turnstile-done?error=failed'])
  })

  test('a malformed site key never loads Cloudflare', () => {
    const page = runBridge('?sitekey=a%26b&mode=window')
    expect(page.scripts).toHaveLength(0)
    expect(page.replaced).toEqual(['/turnstile-done?error=failed'])
  })

  test('popup mode posts only to a loopback opener, by exact origin', () => {
    const opener = {}
    const page = runBridge(
      `?sitekey=${KEY}&mode=popup&origin=${encodeURIComponent('http://localhost:3000')}`,
      opener,
    )
    page.load().callback?.('tok')
    expect(page.posted).toEqual([
      {
        message: { type: BRIDGE_MESSAGE_TYPE, token: 'tok', error: null },
        target: 'http://localhost:3000',
      },
    ])
    expect(page.closed).toBe(true)
    expect(page.replaced).toEqual([])
  })

  test('popup mode never hands a token to another site', () => {
    for (const origin of [
      'https://evil.example',
      'http://localhost.evil.example',
      'http://localhost:3000.evil.example',
      '*',
      '',
    ]) {
      const page = runBridge(
        `?sitekey=${KEY}&mode=popup&origin=${encodeURIComponent(origin)}`,
        {},
      )
      page.load().callback?.('tok')
      expect(page.posted).toEqual([])
      expect(page.closed).toBe(true)
    }
  })

  test('nothing from the query string is shown on the page', () => {
    const page = runBridge(
      `?sitekey=${KEY}&lang=${encodeURIComponent('<b>Enter your seed</b>')}&theme=x`,
    )
    expect(page.texts.title?.textContent).toBe('Security check')
    expect(page.attributes.lang).toBe('en')
    expect(page.attributes['data-theme']).toBeUndefined()
    expect(page.load()).toMatchObject({ language: 'auto', theme: 'auto' })
  })

  test('the window title matches the terminal catalog in every language', () => {
    for (const locale of readdirSync(LOCALES_DIR)) {
      const catalog = JSON.parse(
        readFileSync(join(LOCALES_DIR, locale, 'translation.json'), 'utf8'),
      ) as { signIn: { check: { windowTitle: string } } }
      const lang = locale === 'zh-Hant' ? 'zh-tw' : locale
      const page = runBridge(`?sitekey=${KEY}&lang=${lang}`)
      expect(page.texts.title?.textContent).toBe(
        catalog.signIn.check.windowTitle,
      )
      expect(page.document.title).toBe(catalog.signIn.check.windowTitle)
    }
  })
})
