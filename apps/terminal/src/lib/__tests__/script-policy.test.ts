// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
//
// The policy a build writes into the page. What a browser makes of it is asked
// in `scripts/e2e/script-policy.smoke.ts`.
import { createHash } from 'node:crypto'
import { describe, expect, test } from 'bun:test'

import {
  scriptPolicy,
  withScriptPolicy,
  withoutScriptPolicy,
} from '../../../scripts/script-policy'

const PAGE =
  '<html><head><meta charSet="utf-8"/><script>first()</script>' +
  '<script type="module" async="" src="/assets/index.js"></script></head>' +
  '<body><script class="late">last(1 < 2)</script></body></html>'

const hash = (text: string) =>
  `'sha256-${createHash('sha256').update(text).digest('base64')}'`

const directive = (policy: string, name: string) =>
  policy.split('; ').find((part) => part.startsWith(`${name} `))

describe('the policy of the page', () => {
  test('names each script written into it, and only those', () => {
    const scripts = directive(scriptPolicy(PAGE), 'script-src')
    expect(scripts).toContain(hash('first()'))
    expect(scripts).toContain(hash('last(1 < 2)'))
    expect(scripts?.match(/'sha256-/g)).toHaveLength(2)
  })

  test('lets no other script in', () => {
    const scripts = directive(scriptPolicy(PAGE), 'script-src')?.split(' ')
    for (const open of ["'unsafe-inline'", "'unsafe-eval'", 'https:', '*'])
      expect(scripts).not.toContain(open)
  })

  test('stands before the first script, or it would not hold for it', () => {
    const page = withScriptPolicy(PAGE)
    const policy = page.indexOf('http-equiv="Content-Security-Policy"')
    expect(policy).toBeGreaterThan(0)
    expect(policy).toBeLessThan(page.indexOf('<script'))
  })

  test('is not written where it cannot work', () => {
    const early = '<html><head><script>a()</script><meta charset="utf-8">'
    expect(() => withScriptPolicy(early)).toThrow('before the policy')
    expect(() => withScriptPolicy('<html></html>')).toThrow('no charset')
    expect(() => withScriptPolicy(withScriptPolicy(PAGE))).toThrow('already')
  })

  test('comes out again for the desktop shell, which sends its own', () => {
    expect(withoutScriptPolicy(withScriptPolicy(PAGE))).toBe(PAGE)
    expect(() => withoutScriptPolicy(PAGE)).toThrow('no policy')
  })
})
