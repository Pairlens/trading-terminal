// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'bun:test'

import {
  PAIRLENS_CLOUD_SITE_KEY,
  bridgeUrl,
  failureFromBridgeError,
  failureFromDesktopError,
  isPlausibleToken,
  resolveSignInCheckMode,
  resolveSiteKey,
  turnstileLanguage,
} from '../config'
import { describeSendRefusal } from '../refusal'
import type { SignInCheckFailure } from '../config'

const LOCALES_DIR = join(import.meta.dir, '..', '..', '..', 'locales')

describe('site key', () => {
  test('Pairlens Cloud builds use the cloud widget by default', () => {
    expect(
      resolveSiteKey({ appServerUrl: 'https://api.pairlens.finance' }),
    ).toBe(PAIRLENS_CLOUD_SITE_KEY)
    expect(
      resolveSiteKey({ appServerUrl: 'https://api.pairlens.finance/' }),
    ).toBe(PAIRLENS_CLOUD_SITE_KEY)
  })

  test('any other App Server has no check unless a key is configured', () => {
    expect(resolveSiteKey({ appServerUrl: 'http://localhost:4046' })).toBeNull()
    expect(resolveSiteKey({ appServerUrl: undefined })).toBeNull()
    expect(
      resolveSiteKey({
        siteKey: '1x00000000000000000000AA',
        appServerUrl: 'http://localhost:4046',
      }),
    ).toBe('1x00000000000000000000AA')
  })

  test('an explicit empty or malformed key turns the check off', () => {
    expect(
      resolveSiteKey({
        siteKey: '',
        appServerUrl: 'https://api.pairlens.finance',
      }),
    ).toBeNull()
    expect(resolveSiteKey({ siteKey: 'a&b=c' })).toBeNull()
  })
})

describe('mode', () => {
  const key = PAIRLENS_CLOUD_SITE_KEY
  const at = (href: string) => {
    const url = new URL(href)
    return { protocol: url.protocol, hostname: url.hostname }
  }

  test('no key, no check', () => {
    expect(
      resolveSignInCheckMode({
        siteKey: null,
        isDesktop: true,
        location: at('https://terminal.pairlens.finance/'),
      }),
    ).toBe('off')
  })

  test('the desktop always uses its native window', () => {
    expect(
      resolveSignInCheckMode({
        siteKey: key,
        isDesktop: true,
        location: { protocol: 'tauri:', hostname: 'localhost' },
      }),
    ).toBe('window')
  })

  test('a real https host renders inline, loopback borrows the popup', () => {
    expect(
      resolveSignInCheckMode({
        siteKey: key,
        isDesktop: false,
        location: at('https://terminal.pairlens.finance/sign-in'),
      }),
    ).toBe('inline')
    for (const href of [
      'http://localhost:3000/',
      'http://127.0.0.1:3111/',
      'http://[::1]:3000/',
    ]) {
      expect(
        resolveSignInCheckMode({
          siteKey: key,
          isDesktop: false,
          location: at(href),
        }),
      ).toBe('popup')
    }
  })

  test('plain http on a LAN address has no way to solve it', () => {
    expect(
      resolveSignInCheckMode({
        siteKey: key,
        isDesktop: false,
        location: at('http://192.168.1.20:3000/'),
      }),
    ).toBe('off')
  })
})

describe('language', () => {
  test('every terminal locale maps onto a language Turnstile speaks', () => {
    for (const locale of readdirSync(LOCALES_DIR)) {
      expect(turnstileLanguage(locale)).not.toBe('auto')
    }
    expect(turnstileLanguage('zh-Hant')).toBe('zh-tw')
    expect(turnstileLanguage('pt-BR')).toBe('pt')
    expect(turnstileLanguage('xx')).toBe('auto')
    expect(turnstileLanguage(undefined)).toBe('auto')
  })
})

describe('bridge url and results', () => {
  test('builds the bridge url with only the fields it reads', () => {
    expect(
      bridgeUrl('https://terminal.pairlens.finance/turnstile.html', {
        siteKey: PAIRLENS_CLOUD_SITE_KEY,
        theme: 'dark',
        language: 'es',
        mode: 'popup',
        origin: 'http://localhost:3000',
      }),
    ).toBe(
      `https://terminal.pairlens.finance/turnstile.html?sitekey=${PAIRLENS_CLOUD_SITE_KEY}&theme=dark&lang=es&mode=popup&origin=http%3A%2F%2Flocalhost%3A3000`,
    )
  })

  test('a token must be something a header can carry', () => {
    expect(isPlausibleToken('0.abc_DEF-123.x')).toBe(true)
    expect(isPlausibleToken('')).toBe(false)
    expect(isPlausibleToken('a b')).toBe(false)
    expect(isPlausibleToken('a\r\nx: y')).toBe(false)
    expect(isPlausibleToken('x'.repeat(2049))).toBe(false)
    expect(isPlausibleToken(42)).toBe(false)
  })

  test('desktop and bridge errors map onto the failure reasons', () => {
    expect(failureFromDesktopError('closed')).toBe('closed')
    expect(failureFromDesktopError('timeout')).toBe('timeout')
    expect(failureFromDesktopError('busy')).toBe('failed')
    expect(failureFromDesktopError(new Error('boom'))).toBe('failed')
    expect(failureFromBridgeError('unsupported')).toBe('unsupported')
    expect(failureFromBridgeError('blocked')).toBe('blocked')
    expect(failureFromBridgeError('110200')).toBe('failed')
  })
})

describe('refusal messages', () => {
  const t = (key: string) => key

  test('a refusal about something else keeps the server message', () => {
    expect(
      describeSendRefusal({ code: 'RATE_LIMITED' }, 'blocked', t),
    ).toBeNull()
    expect(describeSendRefusal(null, null, t)).toBeNull()
  })

  test('a missing token says what actually went wrong on this side', () => {
    expect(
      describeSendRefusal({ code: 'CAPTCHA_REQUIRED' }, 'blocked', t),
    ).toBe('signIn.check.blocked')
    expect(describeSendRefusal({ code: 'CAPTCHA_REQUIRED' }, null, t)).toBe(
      'signIn.check.required',
    )
    expect(describeSendRefusal({ code: 'CAPTCHA_FAILED' }, null, t)).toBe(
      'signIn.check.rejected',
    )
  })

  test('every message the check can show is translated', () => {
    const en = JSON.parse(
      readFileSync(join(LOCALES_DIR, 'en', 'translation.json'), 'utf8'),
    ) as { signIn: { check: Record<string, string> } }
    const failures: Array<SignInCheckFailure> = [
      'blocked',
      'closed',
      'failed',
      'timeout',
      'unsupported',
    ]
    for (const key of [...failures, 'required', 'rejected', 'windowTitle']) {
      expect(typeof en.signIn.check[key]).toBe('string')
    }
  })
})
