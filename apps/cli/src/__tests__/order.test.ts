// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What `order` sends, read from the outgoing request.
 *
 * Every order failed for months ("destroyed"), because the command switched
 * the connector off before it signed in. That also hid a worse one: the mode
 * was not passed along, so a paper order on an exchange without a demo account
 * would have been a real one.
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { LEGAL_VERSION } from '@pairlens/shared/legal-acknowledgments'
import { writeCliSetup } from '../cli-config'
import { spentToday, tallyPath } from '../live-tally'

const HERE = dirname(new URL(import.meta.url).pathname)
const CLI = resolve(HERE, '..', 'index.ts')
const STUB = resolve(HERE, 'fixtures', 'upbit-order-stub.ts')

let dir: string
let config: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pairlens-cli-order-'))
  config = join(dir, 'cli.json')
  writeCliSetup(
    {
      country: 'CL',
      legal: { version: LEGAL_VERSION, at: new Date().toISOString() },
      live: { maxOrderUsd: 100, maxDayUsd: 150 },
    },
    config,
  )
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

const KEYS = {
  UPBIT_API_KEY: 'test-key',
  UPBIT_API_SECRET: 'test-secret',
  OKX_API_KEY: '',
  OKX_API_SECRET: '',
}

async function order(
  flags: Record<string, string>,
  env: Record<string, string> = KEYS,
) {
  const args = Object.entries({
    market: 'upbit',
    pair: 'BTC-USDT',
    side: 'buy',
    type: 'limit',
    size: '0.01',
    price: '1000',
    ...flags,
  })
    .filter(([, value]) => value !== '')
    .flatMap(([key, value]) => [`--${key}`, value])
  const proc = Bun.spawn(['bun', '--preload', STUB, CLI, 'order', ...args], {
    stdout: 'pipe',
    stderr: 'pipe',
    env: { ...process.env, ...env, PAIRLENS_CLI_CONFIG: config },
  })
  const [code, stdout, stderr] = await Promise.all([
    proc.exited,
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
  ])
  const bodies = (what: RegExp) =>
    [...stderr.matchAll(what)].map(
      ([, body]) => JSON.parse(body) as Record<string, unknown>,
    )
  const sent = bodies(/\[order-sent\] (.+)/g)
  const lookedAt = bodies(/\[looked-at\] (.+)/g)
  const said = stderr
    .split('\n')
    .filter((line) => line.startsWith('{'))
    .map((line) => JSON.parse(line) as Record<string, unknown>)
  return { code, stdout, error: said[0], sent, lookedAt }
}

describe('order', () => {
  it('sends a live order', async () => {
    const result = await order({ mode: 'live' })
    expect(result.sent).toEqual([
      {
        market: 'USDT-BTC',
        side: 'bid',
        ord_type: 'limit',
        price: '1000',
        volume: '0.01',
        // Ours, so that an order whose answer got lost can be found again.
        identifier: expect.stringMatching(/^[0-9a-f]{32}$/),
      },
    ])
    expect(JSON.parse(result.stdout)).toEqual({
      status: 'accepted',
      market: 'upbit',
      mode: 'live',
      orderId: 'order-1',
      worthUsd: 10,
    })
    expect(result.code).toBe(0)
  })

  it('has a paper order looked over where there is no demo account', async () => {
    const result = await order({ mode: 'paper' })
    expect(result.sent).toEqual([])
    expect(result.lookedAt).toEqual([
      {
        market: 'USDT-BTC',
        side: 'bid',
        ord_type: 'limit',
        price: '1000',
        volume: '0.01',
      },
    ])
    expect(JSON.parse(result.stdout)).toMatchObject({
      status: 'checked',
      mode: 'paper',
    })
    expect(result.code).toBe(0)
  })

  it('refuses a word it does not know instead of guessing', async () => {
    const wrong = [
      ['mode', 'Paper'],
      ['side', 'Buy'],
      ['type', 'stop'],
    ]
    for (const [flag, value] of wrong) {
      const result = await order({ mode: 'live', [flag]: value })
      expect(result.sent, flag).toEqual([])
      expect(result.error.status, flag).toBe('usage')
      expect(result.error.error, flag).toContain(`--${flag} must be`)
      expect(result.code, flag).toBe(1)
    }
  })

  it('sends nothing above the limit for one order', async () => {
    // 1 BTC with a limit of 1,000: what somebody types who meant 1,000 USDT.
    const result = await order({ mode: 'live', size: '1' })
    expect(result.sent).toEqual([])
    expect(result.error).toMatchObject({
      status: 'over-limit',
      worthUsd: 1000,
      maxOrderUsd: 100,
    })
    expect(result.code).toBe(1)
  })

  it('counts a sell at what the market pays, not at its limit price', async () => {
    // A limit of 1 sells at 50,000. Counted at 1, the order would pass.
    const result = await order({
      mode: 'live',
      side: 'sell',
      size: '0.01',
      price: '1',
    })
    expect(result.sent).toEqual([])
    expect(result.error).toMatchObject({ status: 'over-limit', worthUsd: 500 })
  })

  it('stops a loop of small orders at the limit for a day', async () => {
    const small = { mode: 'live', size: '0.06' }
    expect((await order(small)).code).toBe(0)
    expect((await order(small)).code).toBe(0)
    const third = await order(small)
    expect(third.sent).toEqual([])
    expect(third.error).toMatchObject({
      status: 'over-limit',
      spentUsd: 120,
      maxDayUsd: 150,
    })
    expect(spentToday(tallyPath(config))).toBe(120)
  })

  it('says so when no answer came back, and counts the order', async () => {
    const result = await order(
      { mode: 'live' },
      { ...KEYS, UPBIT_STUB_ANSWER: 'nothing' },
    )
    expect(result.sent).toHaveLength(1)
    expect(result.error.status).toBe('unknown')
    expect(result.error.error).toContain('`orders`')
    expect(spentToday(tallyPath(config))).toBe(10)
    // It is looked for three times first, seconds apart.
  }, 20_000)

  it('never takes the key of another exchange', async () => {
    const result = await order(
      { mode: 'live' },
      { OKX_API_KEY: 'okx-key', OKX_API_SECRET: 'okx-secret' },
    )
    expect(result.sent).toEqual([])
    expect(result.error.error).toContain('UPBIT_API_KEY')
  })

  it('wants a price with a limit order and none with a market order', async () => {
    const wrong: Array<Record<string, string>> = [
      { price: '' },
      { type: 'market' },
    ]
    for (const flags of wrong) {
      const result = await order({ mode: 'live', ...flags })
      expect(result.sent).toEqual([])
      expect(result.error).toMatchObject({ status: 'usage' })
      expect(result.error.error).toContain('--price')
    }
  })
})
