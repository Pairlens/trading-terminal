// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What Vercel sends along with our two sites, read from their vercel.json.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'bun:test'

interface Rule {
  source: string
  headers: Array<{ key: string; value: string }>
}

/** The headers an address gets, and a complaint when two rules say the same. */
function headersOf(app: string, path: string): Map<string, string> {
  const file = join(import.meta.dir, '../../apps', app, 'vercel.json')
  const { headers } = JSON.parse(readFileSync(file, 'utf8')) as {
    headers: Array<Rule>
  }
  const sent = new Map<string, string>()
  for (const rule of headers) {
    if (!new RegExp(`^${rule.source}$`).test(path)) continue
    for (const { key, value } of rule.headers) {
      if (sent.has(key)) throw new Error(`${path} gets ${key} twice`)
      sent.set(key, value)
    }
  }
  return sent
}

const ADDRESSES = {
  marketing: ['/', '/mcp', '/docs/quickstart', '/docs/quickstart.md'],
  terminal: [
    '/',
    '/spot/okx/BTC-USDT',
    '/sign-in',
    '/assets/index-abc.js',
    '/go.html',
    '/turnstile.html',
    // Not the pages above: these answer with the terminal itself.
    '/go.html/x',
    '/turnstile.html5',
  ],
}

for (const [app, paths] of Object.entries(ADDRESSES)) {
  describe(app, () => {
    for (const path of paths) {
      test(`${path} opens in nobody else's page`, () => {
        const sent = headersOf(app, path)
        expect(sent.get('Content-Security-Policy')).toContain(
          "frame-ancestors 'none'",
        )
        expect(sent.get('X-Frame-Options')).toBe('DENY')
        expect(sent.get('X-Content-Type-Options')).toBe('nosniff')
        expect(sent.has('Referrer-Policy')).toBe(true)
      })
    }
  })
}

test('the two small pages keep their own, stricter policy', () => {
  for (const path of ['/go.html', '/turnstile.html']) {
    const sent = headersOf('terminal', path)
    expect(sent.get('Content-Security-Policy')).toStartWith(
      "default-src 'none'",
    )
    expect(sent.get('Referrer-Policy')).toBe('no-referrer')
  }
})
