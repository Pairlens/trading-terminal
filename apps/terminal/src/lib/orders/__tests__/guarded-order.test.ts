// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What stands between an order and the exchange, whoever placed it. */
import { afterAll, beforeEach, describe, expect, test } from 'bun:test'

import type { OrderResult } from '@pairlens/market-engine/types'
import type { TerminalOrder } from '../terminal-order'
import { installBrowserGlobals } from '@/lib/security/vault/__tests__/test-globals'

installBrowserGlobals()
const { createGuardedOrder } = await import('../guarded-order')
const { perpOrder } = await import('../terminal-order')
const { COUNTRY_KEY } = await import('@/lib/region-settings')
const { LEGAL_ACK_KEY, LEGAL_VERSION } = await import('@/lib/onboarding-state')
const { balanceScopeFor, setCredentialAliases } =
  await import('@/lib/venues/credential-alias')
const { clearBalances, upsertBalance } = await import('@/stores/balances-store')
const { hush, useMessagesStore } = await import('@/lib/messages')
const { useRiskConfigStore } = await import('@/stores/risk-config-store')
const { __resetVaultSessionForTests: forgetTheVault } =
  await import('@/lib/security/vault/vault-session')

const market = 'kucoin-futures'
const pair = 'BTC-USDT-USDT'
const PRICE = 60_000

let sent: Array<Record<string, unknown>> = []
let answer: OrderResult = { success: true, orderId: '1' }
let lossesCounted = Promise.resolve()
const place = createGuardedOrder(
  {
    execute: async (_, params) => {
      sent.push(params)
      return answer
    },
  },
  () =>
    new Map([
      [`ticker:${market}:${pair}`, { cached: { ticker: { last: PRICE } } }],
    ]),
  () => lossesCounted,
)

/** One contract is 0.001 BTC here, so 60 dollars. */
const order = (extra: Partial<Parameters<typeof perpOrder>[0]> = {}) =>
  perpOrder({
    market,
    pair,
    side: 'buy',
    type: 'market',
    contracts: '1',
    contractSize: 0.001,
    reduceOnly: false,
    account: { id: 'mine', mode: 'live' },
    ...extra,
  })

const risk = useRiskConfigStore.getState()

beforeEach(() => {
  sent = []
  answer = { success: true, orderId: '1' }
  lossesCounted = Promise.resolve()
  localStorage.setItem(COUNTRY_KEY, 'CL')
  localStorage.setItem(
    LEGAL_ACK_KEY,
    JSON.stringify({ version: LEGAL_VERSION, at: '2026-12-25T00:00:00.000Z' }),
  )
  // Another test file may have left it locked, and a locked vault sends nothing.
  forgetTheVault()
  clearBalances()
  localStorage.removeItem('pairlens:risk-config')
  useRiskConfigStore.setState(risk)
})

afterAll(() => {
  setCredentialAliases([])
  clearBalances()
  useRiskConfigStore.setState(risk)
})

const refused = async (asked: TerminalOrder) => {
  await expect(place(asked)).rejects.toThrow()
  expect(sent).toEqual([])
}

describe('before "Before you trade" is done', () => {
  beforeEach(() => localStorage.removeItem(COUNTRY_KEY))

  test('nothing opens', () => refused(order()))

  test('a position still closes', async () => {
    await place(order({ side: 'sell', reduceOnly: true }))
    expect(sent).toHaveLength(1)
  })
})

test('a locked terminal sends nothing', async () => {
  useRiskConfigStore.getState().lock()
  await refused(order())
})

test('an order that went in without its stop loss says so, and stays', async () => {
  const waiting = () =>
    useMessagesStore.getState().messages.filter((m) => !m.leaving)
  await place(order())
  expect(waiting()).toEqual([])
  answer = { ...answer, without: 'Invalid TP/SL price.' }
  await place(order())
  expect(waiting()).toMatchObject([{ look: 'need', stays: true }])
  hush()
})

test('an order that was only looked at says that nothing was placed', async () => {
  answer = { success: true, onlyLookedAt: true }
  await place(
    order({ market: 'kraken', account: { id: 'mine', mode: 'paper' } }),
  )
  const [message] = useMessagesStore.getState().messages
  expect(message).toMatchObject({ look: 'note' })
  expect(message.title).toContain('Kraken')
  hush()
})

describe('while a loss is still being measured', () => {
  test('an order waits, and then meets the limit', async () => {
    let counted = () => {}
    lossesCounted = new Promise((resolve) => (counted = resolve))
    const placed = place(order())
    await Bun.sleep(1)
    expect(sent).toEqual([])
    useRiskConfigStore.getState().lock()
    counted()
    await expect(placed).rejects.toThrow()
    expect(sent).toEqual([])
  })

  test('a close does not wait', async () => {
    lossesCounted = new Promise(() => {})
    await place(order({ side: 'sell', reduceOnly: true }))
    expect(sent).toHaveLength(1)
  })
})

describe('the largest size of one order', () => {
  const holds = (credentialId: string, total = '1000') =>
    upsertBalance({
      credentialId,
      market,
      currency: 'USDT',
      available: total,
      frozen: '0',
      total,
      updatedAt: 0,
    })

  beforeEach(() => {
    // One KuCoin key signs for both, and each side has its own money.
    setCredentialAliases([[market, 'kucoin']])
    useRiskConfigStore.getState().updateConfig({
      maxPositionSize: 10,
      positionSizeAction: 'block_all',
    })
    holds(balanceScopeFor('mine', market))
  })

  test('counts a contract as what it is worth', async () => {
    // 60 dollars of a thousand. As a whole bitcoin it would be 60,000.
    await place(order())
    expect(sent).toHaveLength(1)
  })

  test('stops two contracts, which are over a tenth of the account', () =>
    refused(order({ contracts: '2' })))

  test('is measured on the futures account and not the spot one', async () => {
    // The same key, with a lot more on its spot side.
    holds('mine', '1000000')
    await refused(order({ contracts: '2' }))
  })
})

describe('what reaches the connector', () => {
  test('has an id of its own, and none of our own notes', async () => {
    await place(order({ source: 'copilot' }))
    await place(order())
    const [first, second] = sent
    expect(first).toMatchObject({ action: 'place', market, pair, mode: 'live' })
    expect(first['clientOrderId']).toMatch(/^\w{32}$/)
    expect(first['clientOrderId']).not.toBe(second['clientOrderId'])
    expect(first).not.toHaveProperty('analyticsSource')
    expect(first).not.toHaveProperty('contractSize')
  })

  test('keeps the id an order came with', async () => {
    await place({ ...order(), clientOrderId: 'again' })
    expect(sent[0]['clientOrderId']).toBe('again')
  })
})
