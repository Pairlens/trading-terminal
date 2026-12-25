// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * public/go.html is where the desktop app sends a sign-up, so that the browser
 * that opened an affiliate link can add its code. It has no build step and
 * shares nothing with the terminal but a storage key and a query parameter.
 * These run the real go.js on the address and the storage the terminal's own
 * code writes.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  mock,
  spyOn,
  test,
} from 'bun:test'
import { QueryClient } from '@tanstack/react-query'
import {
  AFFILIATE_VENUES,
  defaultAffiliateLinks,
} from '@pairlens/shared/affiliates'

import {
  canHandOffSignUp,
  captureReferral,
  getReferralCode,
  handsOffSignUps,
  signUpHandOffUrl,
  terminalLink,
} from '../referral'
import { rememberAffiliate } from '@/hooks/use-affiliate'
import { api } from '@/lib/api'

const PUBLIC_DIR = join(import.meta.dir, '..', '..', '..', 'public')
const SOURCE = readFileSync(join(PUBLIC_DIR, 'go.js'), 'utf8')

const originalWindow = globalThis.window
const originalFetch = globalThis.fetch
let stored: Map<string, string>

/** The browser on somebody's computer, at the address it just opened. */
function browserAt(address: string) {
  const { search } = new URL(address)
  const localStorage = {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
  }
  return { localStorage, location: { search } }
}

function openAffiliateLink(name: string) {
  const browser = browserAt(`https://terminal.pairlens.finance/?ref=${name}`)
  globalThis.window = browser as unknown as typeof globalThis.window
  captureReferral(browser.location.search)
}

/** Runs go.js and answers what it asked and where the visitor ended up. */
async function visit(
  address: string,
  answer: () => Promise<Response>,
  storage: 'open' | 'blocked' = 'open',
) {
  const asked: Array<string> = []
  const shown = { name: { textContent: '' }, logo: { src: '' } }
  const { localStorage, location } = browserAt(address)
  const went = await new Promise<string>((resolve) => {
    const window = {
      get localStorage() {
        if (storage === 'blocked') throw new Error('SecurityError')
        return localStorage
      },
      fetch: (url: string) => {
        asked.push(url)
        return answer()
      },
    }
    const document = {
      title: '',
      getElementById: (id: 'name' | 'logo') => shown[id],
    }
    new Function('window', 'document', 'location', SOURCE)(window, document, {
      ...location,
      replace: resolve,
    })
  })
  return { asked, shown, went }
}

const answers = (url: string) => () =>
  Promise.resolve(
    Response.json({
      ref: null,
      links: { okx: { venue: 'okx', url, source: 'affiliate' } },
    }),
  )

beforeEach(() => {
  stored = new Map()
})

afterEach(() => {
  globalThis.window = originalWindow
  globalThis.fetch = originalFetch
  mock.restore()
})

describe('a sign-up from the desktop app', () => {
  test('carries the code of the affiliate whose link the browser opened first', async () => {
    openAffiliateLink('crypto-jane')
    openAffiliateLink('somebody-else')

    const { asked, went } = await visit(
      signUpHandOffUrl('okx'),
      answers('https://www.okx.com/join/47447298'),
    )

    expect(asked).toEqual([
      'https://api.pairlens.finance/api/affiliate-links?ref=crypto-jane',
    ])
    expect(went).toBe('https://www.okx.com/join/47447298')
  })

  test('without an affiliate, still gets the link the App Server has', async () => {
    for (const storage of ['open', 'blocked'] as const) {
      const { asked, went } = await visit(
        signUpHandOffUrl('okx'),
        answers('https://www.okx.com/join/PAIRLENS'),
        storage,
      )
      expect(asked).toEqual([
        'https://api.pairlens.finance/api/affiliate-links',
      ])
      expect(went).toBe('https://www.okx.com/join/PAIRLENS')
    }
  })

  test('reaches the public page of every venue when the App Server is no help', async () => {
    const noHelp = [
      () => Promise.reject(new TypeError('Failed to fetch')),
      () => Promise.resolve(new Response('Bad gateway', { status: 502 })),
      () => Promise.resolve(Response.json({ error: 'slow down' })),
    ]
    for (const { id, label, signupUrl } of AFFILIATE_VENUES) {
      for (const answer of noHelp) {
        const { shown, went } = await visit(signUpHandOffUrl(id), answer)
        expect(went).toBe(signupUrl)
        expect(shown.name.textContent).toBe(label)
        const logo = readFileSync(join(PUBLIC_DIR, shown.logo.src))
        expect(logo.length).toBeGreaterThan(0)
      }
    }
  })

  test('cannot be sent anywhere but a venue', async () => {
    for (const venue of ['https://evil.example', 'constructor', '__proto__']) {
      const { asked, went } = await visit(
        signUpHandOffUrl(venue),
        answers('https://www.okx.com/join/47447298'),
      )
      expect(asked).toEqual([])
      expect(went).toBe('/')
    }
    const { went } = await visit(
      signUpHandOffUrl('okx'),
      answers('javascript:alert(1)'),
    )
    expect(went).toBe(defaultAffiliateLinks().okx.url)
  })
})

test('only the desktop app on Pairlens Cloud leaves sign-ups to the browser', () => {
  const cloud = 'https://api.pairlens.finance'
  const own = 'https://pairlens.example.com'
  const on = (isDesktop: boolean, appServerUrl: string) =>
    handsOffSignUps({ isDesktop, appServerUrl })
  expect(on(true, cloud)).toBe(true)
  expect(on(false, cloud)).toBe(false)
  expect(on(true, own)).toBe(false)
  expect(on(true, '')).toBe(false)
})

test('a sign-up is handed off only while the hosted terminal can take it', async () => {
  const file =
    (type: string, status = 200) =>
    () =>
      Promise.resolve(
        new Response(null, { status, headers: { 'content-type': type } }),
      )
  const canHandOff = (answer: () => Promise<Response>) => {
    globalThis.fetch = answer as unknown as typeof fetch
    return canHandOffSignUp()
  }

  expect(await canHandOff(file('application/javascript'))).toBe(true)
  // Down, unreachable, or a deployment from before go.js, which answers any
  // address with the terminal itself.
  expect(await canHandOff(file('application/javascript', 503))).toBe(false)
  expect(await canHandOff(() => Promise.reject(new TypeError()))).toBe(false)
  expect(await canHandOff(file('text/html; charset=utf-8'))).toBe(false)
})

test('the link a phone sends to a computer brings the affiliate along', () => {
  const terminal = 'https://terminal.pairlens.finance'
  openAffiliateLink('crypto-jane')
  const sent = terminalLink(terminal, getReferralCode())

  stored = new Map()
  const { search } = new URL(sent)
  captureReferral(search)
  expect(getReferralCode()).toBe('crypto-jane')

  expect(terminalLink(terminal, null)).toBe(terminal)
})

test('an account hears of the affiliate once, and only when somebody signs in', async () => {
  // At the call rather than at `fetch`: a write leaves the device only with a
  // session (lib/signed-out-write.ts), and there is none to have in here.
  const tell = spyOn(api, 'shareAffiliate').mockResolvedValue({
    ref: 'crypto-jane',
  })
  const queryClient = new QueryClient()
  openAffiliateLink('crypto-jane')

  rememberAffiliate('', undefined, queryClient)
  expect(tell).not.toHaveBeenCalled()

  rememberAffiliate('', 'user-1', queryClient)
  await Bun.sleep(0)
  rememberAffiliate('', 'user-1', queryClient)
  await Bun.sleep(0)
  expect(tell.mock.calls).toEqual([['crypto-jane']])
})
