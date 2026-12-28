// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What "you need not ask me" covers, when it ends, and what it never replaces.
 */
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  setSystemTime,
  test,
} from 'bun:test'

import type { StandingOk } from '../standing-ok'
import { installBrowserGlobals } from '@/lib/security/vault/__tests__/test-globals'

installBrowserGlobals()

const { giveOk, okFor, okInWords, readOks, standingOk, withOk, withoutOk } =
  await import('../standing-ok')
const { appRun } = await import('@/lib/app-run')
const { COUNTRY_KEY } = await import('@/lib/region-settings')
const { LEGAL_ACK_KEY, LEGAL_VERSION } = await import('@/lib/onboarding-state')
const { registerTradingGateHost, settleTradingSetup } =
  await import('@/lib/trading-readiness')

const accept = (version = LEGAL_VERSION) => {
  localStorage.setItem(COUNTRY_KEY, 'ES')
  localStorage.setItem(
    LEGAL_ACK_KEY,
    JSON.stringify({ version, at: '2026-12-28T00:00:00.000Z' }),
  )
}
const acceptNothing = () => {
  localStorage.removeItem(COUNTRY_KEY)
  localStorage.removeItem(LEGAL_ACK_KEY)
}

const NO_WAY = { password: false, evenAfterWeb: false }
const given = async (...args: Parameters<typeof giveOk>) => {
  const ok = await giveOk(...args)
  if (!ok) throw new Error('Not given')
  return ok
}
const live = okFor('live', 'okx')
const paper = okFor('paper', 'okx')

beforeEach(() => accept())
afterEach(() => {
  setSystemTime()
  acceptNothing()
})

describe('what it covers', () => {
  test('real money on one exchange, and nothing else', async () => {
    const oks = [await given(live, 'always', NO_WAY)]
    expect(standingOk(oks, 'live', 'okx')).toBeDefined()
    expect(standingOk(oks, 'live', 'OKX')).toBeDefined()
    expect(standingOk(oks, 'live', 'okx-futures')).toBeUndefined()
    expect(standingOk(oks, 'live', 'kraken')).toBeUndefined()
    expect(standingOk(oks, 'paper', 'okx')).toBeUndefined()
  })

  test('paper everywhere, and never real money', async () => {
    const oks = [await given(paper, 'always', NO_WAY)]
    expect(standingOk(oks, 'paper', 'kraken')).toBeDefined()
    expect(standingOk(oks, 'live', 'okx')).toBeUndefined()
  })

  test('the last word counts, and taking it back is one word', async () => {
    const both = withOk(
      withOk([], await given(live, 'always', NO_WAY)),
      await given(live, 'today', NO_WAY),
    )
    expect(both.map(({ lasts }) => lasts)).toEqual(['today'])
    expect(withoutOk(both, live)).toEqual([])
    expect(withoutOk(both, paper)).toEqual(both)
  })
})

describe('when it ends', () => {
  test('today ends at midnight, where the person is', async () => {
    setSystemTime(new Date(2026, 11, 28, 23, 59, 0))
    const oks = [await given(live, 'today', NO_WAY)]
    expect(oks[0].until).toBe(new Date(2026, 11, 29).getTime())
    expect(standingOk(oks, 'live', 'okx')).toBeDefined()
    setSystemTime(new Date(2026, 11, 29, 0, 0, 0))
    expect(standingOk(oks, 'live', 'okx')).toBeUndefined()
  })

  test('a session ends with the app', async () => {
    const ok = await given(live, 'session', NO_WAY)
    expect(ok.run).toBe(appRun())
    expect(standingOk([ok], 'live', 'okx')).toBeDefined()
    expect(
      standingOk([{ ...ok, run: 'yesterday' }], 'live', 'okx'),
    ).toBeUndefined()
    expect(standingOk([{ ...ok, run: null }], 'live', 'okx')).toBeUndefined()
  })

  test('always does not end', async () => {
    const oks = [await given(live, 'always', NO_WAY)]
    setSystemTime(new Date(2036, 0, 1))
    expect(standingOk(oks, 'live', 'okx')).toBeDefined()
  })

  test('an agent reads until when', async () => {
    setSystemTime(new Date(2026, 11, 28, 12, 0, 0))
    expect(okInWords(await given(live, 'today', NO_WAY))).toEqual({
      accounts: 'live on okx',
      until: new Date(2026, 11, 29).toISOString(),
    })
  })
})

describe('"Before you trade"', () => {
  test('nobody can allow anything before it, whatever they press', async () => {
    acceptNothing()
    expect(await giveOk(paper, 'always', NO_WAY)).toBeNull()

    const leave = registerTradingGateHost()
    const pressed = giveOk(live, 'always', NO_WAY)
    settleTradingSetup(false)
    expect(await pressed).toBeNull()

    const again = giveOk(live, 'always', NO_WAY)
    accept()
    settleTradingSetup(true)
    expect(await again).not.toBeNull()
    leave()
  })

  test('what was allowed stops when the terms change, and comes back', async () => {
    const oks = [
      await given(live, 'always', NO_WAY),
      await given(paper, 'always', NO_WAY),
    ]
    accept(LEGAL_VERSION - 1)
    expect(standingOk(oks, 'live', 'okx')).toBeUndefined()
    expect(standingOk(oks, 'paper', 'okx')).toBeUndefined()
    accept()
    expect(standingOk(oks, 'live', 'okx')).toBeDefined()
  })
})

test('what cannot be read is not allowed', () => {
  const ok: StandingOk = {
    ...live,
    lasts: 'always',
    until: null,
    run: null,
    evenAfterWeb: true,
  }
  expect(readOks([ok])).toEqual([ok])
  expect(readOks('always')).toEqual([])
  expect(
    readOks([
      null,
      'live',
      { ...ok, lasts: 'forever' },
      { ...ok, market: null },
      { ...ok, market: '' },
      { ...ok, mode: 'real' },
    ]),
  ).toEqual([])
  // Without its end it has none, so it counts as over.
  accept()
  const [endless] = readOks([{ ...ok, lasts: 'today' }])
  expect(standingOk([endless], 'live', 'okx')).toBeUndefined()
})
