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
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { LEGAL_VERSION } from '@pairlens/shared/legal-acknowledgments'
import { writeCliSetup } from '../cli-config'

const HERE = dirname(new URL(import.meta.url).pathname)
const CLI = resolve(HERE, '..', 'index.ts')
const STUB = resolve(HERE, 'fixtures', 'upbit-order-stub.ts')

let dir: string
let config: string

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'pairlens-cli-order-'))
  config = join(dir, 'cli.json')
  writeCliSetup(
    {
      country: 'ES',
      legal: { version: LEGAL_VERSION, at: new Date().toISOString() },
    },
    config,
  )
})

afterAll(() => {
  rmSync(dir, { recursive: true, force: true })
})

async function order(flags: Record<string, string>) {
  const args = Object.entries({
    market: 'upbit',
    pair: 'BTC-USDT',
    side: 'buy',
    type: 'limit',
    size: '0.01',
    price: '1000',
    'api-key': 'test-key',
    'api-secret': 'test-secret',
    ...flags,
  }).flatMap(([key, value]) => [`--${key}`, value])
  const proc = Bun.spawn(['bun', '--preload', STUB, CLI, 'order', ...args], {
    stdout: 'pipe',
    stderr: 'pipe',
    env: { ...process.env, PAIRLENS_CLI_CONFIG: config },
  })
  const [code, stdout, stderr] = await Promise.all([
    proc.exited,
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
  ])
  const sent = [...stderr.matchAll(/\[order-sent\] (.+)/g)].map(
    ([, body]) => JSON.parse(body) as Record<string, unknown>,
  )
  return { code, stdout, stderr, sent }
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
      },
    ])
    expect(JSON.parse(result.stdout)).toEqual({
      status: 'accepted',
      orderId: 'order-1',
    })
    expect(result.code).toBe(0)
  })

  it('never sends a paper order to an exchange without a demo account', async () => {
    const result = await order({ mode: 'paper' })
    expect(result.sent).toEqual([])
    expect(result.stderr).toContain('no paper trading environment')
    expect(result.code).toBe(1)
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
      expect(result.stderr, flag).toContain(`--${flag} must be`)
      expect(result.code, flag).toBe(1)
    }
  })
})
