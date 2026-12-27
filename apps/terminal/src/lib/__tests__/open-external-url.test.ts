// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { isOpenableExternalUrl, newTabLink, openExternalUrl } from '../platform'

describe('openExternalUrl', () => {
  test('opens web and mail links', () => {
    for (const url of [
      'https://checkout.stripe.com/c/pay/cs_live_abc',
      'https://openrouter.ai/auth?callback_url=pairlens%3A%2F%2Fx',
      'http://localhost:3000/connect/openrouter',
      'mailto:support@example.com',
    ]) {
      expect(isOpenableExternalUrl(url)).toBe(true)
    }
  })

  test('refuses script, file and app schemes', () => {
    for (const url of [
      'javascript:alert(document.domain)',
      'JavaScript:alert(1)',
      ' javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'file:///etc/passwd',
      'vbscript:msgbox(1)',
      'tauri://localhost/',
      'smb://attacker.example/share',
      '/relative/path',
      '',
    ]) {
      expect(isOpenableExternalUrl(url)).toBe(false)
    }
  })

  test('a refused URL throws before anything opens', async () => {
    const opened: Array<string> = []
    const g = globalThis as unknown as {
      window?: { open: (url: string) => void }
    }
    const previous = g.window
    g.window = { open: (url) => opened.push(url) }
    try {
      await expect(openExternalUrl('javascript:alert(1)')).rejects.toThrow(
        'not a web address',
      )
      expect(opened).toEqual([])
    } finally {
      g.window = previous
    }
  })
})

describe('a click on a link that asks for a new tab', () => {
  const click = (
    link: { href: string; target: string } | null,
    more: Partial<{ button: number; defaultPrevented: boolean }> = {},
  ) =>
    newTabLink({
      button: 0,
      defaultPrevented: false,
      target: { closest: () => link } as unknown as EventTarget,
      ...more,
    })

  test('goes to the browser', () => {
    const href = 'https://www.okx.com/account/users'
    expect(click({ href, target: '_blank' })).toBe(href)
  })

  test('is left alone when it is not one, or somebody already took it', () => {
    const link = { href: 'https://www.okx.com/', target: '_blank' }
    expect(click(null)).toBeNull()
    expect(click({ ...link, target: '' })).toBeNull()
    expect(click({ ...link, href: 'javascript:alert(1)' })).toBeNull()
    expect(click(link, { defaultPrevented: true })).toBeNull()
    expect(click(link, { button: 1 })).toBeNull()
  })
})
