// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Explorer vs Trading-ready, and the request bus the gate sheet answers.
 */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { installBrowserGlobals } from '@/lib/security/vault/__tests__/test-globals'

installBrowserGlobals()

const {
  assertTradingReady,
  completeTradingSetup,
  ensureTradingReady,
  getTradingReadiness,
  isPluginTradingWrite,
  isTradingReady,
  registerTradingGateHost,
  requestTradingSetup,
  settleTradingSetup,
  subscribeTradingReadiness,
  TradingSetupRequiredError,
} = await import('@/lib/trading-readiness')
const { COUNTRY_KEY } = await import('@/lib/region-settings')
const { LEGAL_ACK_KEY, LEGAL_VERSION } = await import('@/lib/onboarding-state')

function acknowledge(version = LEGAL_VERSION): void {
  localStorage.setItem(
    LEGAL_ACK_KEY,
    JSON.stringify({ version, at: '2026-12-15T10:00:00.000Z' }),
  )
}

const offHosts: Array<() => void> = []
function mountHost(): () => void {
  const off = registerTradingGateHost()
  offHosts.push(off)
  return off
}

beforeEach(() => {
  localStorage.removeItem(COUNTRY_KEY)
  localStorage.removeItem(LEGAL_ACK_KEY)
})

afterEach(() => {
  while (offHosts.length) offHosts.pop()!()
  settleTradingSetup(false)
})

describe('readiness', () => {
  test('a fresh profile is an Explorer', () => {
    expect(getTradingReadiness()).toEqual({
      country: { kind: 'unknown' },
      legalAccepted: false,
      ready: false,
    })
  })

  test('needs a declared country AND the current acknowledgments', () => {
    localStorage.setItem(COUNTRY_KEY, 'ES')
    expect(isTradingReady()).toBe(false)
    acknowledge()
    expect(isTradingReady()).toBe(true)
    localStorage.removeItem(COUNTRY_KEY)
    expect(isTradingReady()).toBe(false)
  })

  test('"prefer not to say" can browse but cannot trade', () => {
    localStorage.setItem(COUNTRY_KEY, '')
    acknowledge()
    expect(getTradingReadiness().country.kind).toBe('declined')
    expect(isTradingReady()).toBe(false)
  })

  test('an older acknowledgment version asks again', () => {
    localStorage.setItem(COUNTRY_KEY, 'ES')
    acknowledge(LEGAL_VERSION - 1)
    expect(isTradingReady()).toBe(false)
  })

  test('assert throws the typed error, with the caller message', () => {
    expect(() => assertTradingReady('nope')).toThrow(TradingSetupRequiredError)
    expect(() => assertTradingReady('nope')).toThrow('nope')
    localStorage.setItem(COUNTRY_KEY, 'ES')
    acknowledge()
    expect(() => assertTradingReady()).not.toThrow()
  })
})

describe('completeTradingSetup', () => {
  test('writes the country and the acknowledgment, and notifies', () => {
    let calls = 0
    const off = subscribeTradingReadiness(() => {
      calls += 1
    })
    completeTradingSetup({ country: 'AR', acknowledged: true })
    off()
    expect(localStorage.getItem(COUNTRY_KEY)).toBe('AR')
    expect(isTradingReady()).toBe(true)
    expect(calls).toBeGreaterThanOrEqual(2)
  })

  test('refuses anything that is not a declared country', () => {
    for (const country of ['', 'es', 'ESP', 'Spain']) {
      expect(() => completeTradingSetup({ country })).toThrow()
    }
    expect(localStorage.getItem(COUNTRY_KEY)).toBeNull()
  })
})

describe('isPluginTradingWrite', () => {
  test('new orders, bridge executions and LP increases are writes', () => {
    expect(isPluginTradingWrite('trading:orders', { action: 'place' })).toBe(
      true,
    )
    expect(isPluginTradingWrite('trading:bridge', { action: 'execute' })).toBe(
      true,
    )
    expect(
      isPluginTradingWrite('trading:orders', { action: 'lp-increase' }),
    ).toBe(true)
  })

  test('reads, cancels, closes and LP exits are not', () => {
    for (const action of ['list', 'cancel', 'lp-collect', 'lp-decrease']) {
      expect(isPluginTradingWrite('trading:orders', { action })).toBe(false)
    }
    expect(
      isPluginTradingWrite('trading:orders', {
        action: 'place',
        reduceOnly: true,
      }),
    ).toBe(false)
    expect(isPluginTradingWrite('trading:bridge', { action: 'quote' })).toBe(
      false,
    )
    expect(
      isPluginTradingWrite('market-data:ticker', { action: 'place' }),
    ).toBe(false)
  })
})

describe('the gate request bus', () => {
  test('with no host mounted a request answers false at once', async () => {
    expect(await requestTradingSetup('connect')).toBe(false)
    await expect(ensureTradingReady('order')).rejects.toBeInstanceOf(
      TradingSetupRequiredError,
    )
  })

  test('a ready profile never opens the gate', async () => {
    localStorage.setItem(COUNTRY_KEY, 'ES')
    acknowledge()
    expect(await requestTradingSetup('order')).toBe(true)
  })

  test('finishing the sheet resolves every waiter true', async () => {
    mountHost()
    const first = requestTradingSetup('connect')
    const second = requestTradingSetup('order')
    completeTradingSetup({ country: 'ES', acknowledged: true })
    settleTradingSetup(true)
    expect(await first).toBe(true)
    expect(await second).toBe(true)
  })

  test('closing the sheet resolves false', async () => {
    mountHost()
    const pending = requestTradingSetup('connect')
    settleTradingSetup(false)
    expect(await pending).toBe(false)
  })

  test('"finished" without the records written still answers false', async () => {
    mountHost()
    const pending = requestTradingSetup('connect')
    settleTradingSetup(true)
    expect(await pending).toBe(false)
  })

  test('the last host leaving does not strand a caller', async () => {
    const off = mountHost()
    const pending = requestTradingSetup('order')
    offHosts.pop()
    off()
    expect(await pending).toBe(false)
  })
})
